// 内置用户态 WireGuard 隧道（基于官方 wireguard-go + gVisor netstack）。
// - 无需 root/sudo、无需安装 WireGuard.app、无需修改系统路由或 DNS。
// - 仅通过 STDIN 接收JSON配置（私钥不进命令行参数、不进环境变量、不打日志）。
// - 在 127.0.0.1:0 启动带令牌校验的反向代理，将流量经隧道直连 http://10.88.0.1（SSE 零缓冲）。
// - STDIN 关闭或收到 SIGINT/SIGTERM 时优雅关闭隧道并退出。
package main

import (
	"bufio"
	"context"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httputil"
	"net/netip"
	"net/url"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"golang.zx2c4.com/wireguard/conn"
	"golang.zx2c4.com/wireguard/device"
	"golang.zx2c4.com/wireguard/tun/netstack"
)

type tunnelConfig struct {
	PrivateKey          string `json:"privateKey"`
	Address             string `json:"address"`
	MTU                 int    `json:"mtu"`
	ServerPublicKey     string `json:"serverPublicKey"`
	Endpoint            string `json:"endpoint"`
	AllowedIPs          string `json:"allowedIps"`
	PersistentKeepalive int    `json:"persistentKeepalive"`
	TargetOrigin        string `json:"targetOrigin"`
	ProxyToken          string `json:"proxyToken"`
}

func emitJSON(v any) {
	b, _ := json.Marshal(v)
	fmt.Println(string(b))
}

func fatal(code, msg string) {
	emitJSON(map[string]any{"ready": false, "error": map[string]string{"code": code, "message": msg}})
	os.Exit(1)
}

func base64KeyToHex(b64 string) (string, error) {
	raw, err := base64.StdEncoding.DecodeString(strings.TrimSpace(b64))
	if err != nil {
		return "", fmt.Errorf("invalid base64 key")
	}
	if len(raw) != 32 {
		return "", fmt.Errorf("key must be 32 bytes, got %d", len(raw))
	}
	return hex.EncodeToString(raw), nil
}

func parseLocalAddresses(raw string) ([]netip.Addr, error) {
	parts := strings.Split(raw, ",")
	var addrs []netip.Addr
	for _, p := range parts {
		s := strings.TrimSpace(p)
		if s == "" {
			continue
		}
		if pref, err := netip.ParsePrefix(s); err == nil {
			addrs = append(addrs, pref.Addr())
			continue
		}
		if addr, err := netip.ParseAddr(s); err == nil {
			addrs = append(addrs, addr)
			continue
		}
		return nil, fmt.Errorf("invalid address entry")
	}
	if len(addrs) == 0 {
		return nil, errors.New("no valid tunnel local address")
	}
	return addrs, nil
}

func resolveEndpoint(endpoint string) (string, error) {
	ep := strings.TrimSpace(endpoint)
	if ep == "" {
		return "", errors.New("endpoint is required")
	}
	if ap, err := netip.ParseAddrPort(ep); err == nil {
		return ap.String(), nil
	}
	host, portStr, err := net.SplitHostPort(ep)
	if err != nil {
		return "", fmt.Errorf("invalid endpoint format: %w", err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	ips, err := net.DefaultResolver.LookupNetIP(ctx, "ip", host)
	if err != nil || len(ips) == 0 {
		return "", fmt.Errorf("cannot resolve VPN endpoint host")
	}
	// Prefer IPv4 when available for broad NAT compatibility.
	chosen := ips[0]
	for _, ip := range ips {
		if ip.Is4() {
			chosen = ip
			break
		}
	}
	var port uint16
	if _, err := fmt.Sscanf(portStr, "%d", &port); err != nil || port == 0 {
		return "", errors.New("invalid endpoint port")
	}
	return netip.AddrPortFrom(chosen.Unmap(), port).String(), nil
}

func main() {
	reader := bufio.NewReaderSize(os.Stdin, 64*1024)
	raw, err := reader.ReadBytes('\n')
	if err != nil && !errors.Is(err, io.EOF) {
		fatal("CONFIG_READ_ERROR", "failed to read tunnel configuration from stdin")
	}
	if len(raw) == 0 {
		fatal("CONFIG_READ_ERROR", "empty tunnel configuration on stdin")
	}
	var cfg tunnelConfig
	if err := json.Unmarshal(raw, &cfg); err != nil {
		fatal("INVALID_CONFIG", "invalid JSON configuration")
	}
	// Scrub raw config bytes promptly.
	for i := range raw {
		raw[i] = 0
	}

	if cfg.ProxyToken == "" || len(cfg.ProxyToken) < 16 {
		fatal("INVALID_TOKEN", "proxyToken must be at least 16 characters")
	}
	if cfg.TargetOrigin == "" {
		cfg.TargetOrigin = "http://10.88.0.1"
	}
	targetURL, err := url.Parse(cfg.TargetOrigin)
	if err != nil || (targetURL.Scheme != "http" && targetURL.Scheme != "https") || targetURL.Host == "" {
		fatal("INVALID_TARGET", "invalid targetOrigin URL")
	}
	if cfg.AllowedIPs == "" {
		cfg.AllowedIPs = "10.88.0.1/32"
	}
	if cfg.MTU <= 0 || cfg.MTU > 9000 {
		cfg.MTU = 1420
	}

	privHex, err := base64KeyToHex(cfg.PrivateKey)
	cfg.PrivateKey = ""
	if err != nil {
		fatal("INVALID_PRIVATE_KEY", err.Error())
	}
	peerPubHex, err := base64KeyToHex(cfg.ServerPublicKey)
	if err != nil {
		fatal("INVALID_SERVER_KEY", err.Error())
	}
	localAddrs, err := parseLocalAddresses(cfg.Address)
	if err != nil {
		fatal("INVALID_ADDRESS", err.Error())
	}
	resolvedEndpoint, err := resolveEndpoint(cfg.Endpoint)
	if err != nil {
		fatal("ENDPOINT_RESOLVE_FAILED", err.Error())
	}

	// Userspace netstack TUN: no DNS configured, zero kernel/root changes.
	tunDev, tnet, err := netstack.CreateNetTUN(localAddrs, nil, cfg.MTU)
	if err != nil {
		fatal("NETSTACK_INIT_FAILED", err.Error())
	}

	logger := device.NewLogger(device.LogLevelSilent, "")
	wgDev := device.NewDevice(tunDev, conn.NewDefaultBind(), logger)
	defer wgDev.Close()

	var ipc strings.Builder
	fmt.Fprintf(&ipc, "private_key=%s\n", privHex)
	fmt.Fprintf(&ipc, "public_key=%s\n", peerPubHex)
	fmt.Fprintf(&ipc, "endpoint=%s\n", resolvedEndpoint)
	for _, entry := range strings.Split(cfg.AllowedIPs, ",") {
		s := strings.TrimSpace(entry)
		if s != "" {
			fmt.Fprintf(&ipc, "allowed_ip=%s\n", s)
		}
	}
	if cfg.PersistentKeepalive > 0 {
		fmt.Fprintf(&ipc, "persistent_keepalive_interval=%d\n", cfg.PersistentKeepalive)
	}
	ipcConfig := ipc.String()
	ipc.Reset()
	privHex = ""

	if err := wgDev.IpcSet(ipcConfig); err != nil {
		fatal("WG_IPC_FAILED", "failed to apply WireGuard tunnel configuration")
	}
	if err := wgDev.Up(); err != nil {
		fatal("WG_UP_FAILED", "failed to bring up userspace WireGuard device")
	}

	transport := &http.Transport{
		DialContext:           tnet.DialContext,
		ForceAttemptHTTP2:     false,
		MaxIdleConns:          32,
		IdleConnTimeout:       90 * time.Second,
		TLSHandshakeTimeout:   10 * time.Second,
		ResponseHeaderTimeout: 180 * time.Second,
	}

	proxy := httputil.NewSingleHostReverseProxy(targetURL)
	proxy.Transport = transport
	proxy.FlushInterval = -1 // Unbuffered SSE streaming
	origDirector := proxy.Director
	proxy.Director = func(req *http.Request) {
		origDirector(req)
		req.Header.Del("X-Clawtask-Tunnel-Token")
		req.Host = targetURL.Host
	}
	proxy.ErrorHandler = func(w http.ResponseWriter, r *http.Request, err error) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(http.StatusBadGateway)
		_ = json.NewEncoder(w).Encode(map[string]any{
			"error": map[string]string{
				"code":    "TUNNEL_UPSTREAM_ERROR",
				"message": "Failed to reach AI relay through embedded WireGuard tunnel.",
			},
		})
	}

	expectedToken := []byte(cfg.ProxyToken)
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got := []byte(r.Header.Get("X-Clawtask-Tunnel-Token"))
		if len(got) != len(expectedToken) || subtle.ConstantTimeCompare(got, expectedToken) != 1 {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
		if r.URL.Path == "/__tunnel/status" && r.Method == http.MethodGet {
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			_ = json.NewEncoder(w).Encode(map[string]any{"running": true, "endpoint": resolvedEndpoint, "target": targetURL.String()})
			return
		}
		proxy.ServeHTTP(w, r)
	})

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		fatal("LISTEN_FAILED", "failed to bind local loopback tunnel proxy")
	}
	srv := &http.Server{
		Handler:           handler,
		ReadHeaderTimeout: 15 * time.Second,
	}

	go func() {
		_ = srv.Serve(ln)
	}()

	emitJSON(map[string]any{
		"ready":    true,
		"proxyUrl": "http://" + ln.Addr().String(),
		"endpoint": resolvedEndpoint,
	})

	// Exit cleanly on SIGINT/SIGTERM or parent closing stdin pipe.
	stop := make(chan struct{}, 1)
	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
	go func() {
		<-sigCh
		select {
		case stop <- struct{}{}:
		default:
		}
	}()
	go func() {
		scanner := bufio.NewScanner(reader)
		for scanner.Scan() {
			if strings.TrimSpace(scanner.Text()) == "quit" {
				break
			}
		}
		select {
		case stop <- struct{}{}:
		default:
		}
	}()

	<-stop
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
	wgDev.Close()
}
