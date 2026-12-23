import { AppProvider } from './lib/context';
import { AppShell } from './components/AppShell';

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
