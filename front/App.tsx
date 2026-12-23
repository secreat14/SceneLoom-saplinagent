// Application-owned space for features requested by the user.
// Chat, language selection and Settings are mounted independently in main.tsx.
import { TeachingVideo } from './features/teaching-video/TeachingVideo';

export function App() {
  return <TeachingVideo />;
}
