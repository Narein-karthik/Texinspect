import { Component, type ReactNode } from 'react';
import { reportError } from '../../utils/errorMonitoring';

export class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { reportError('app.render', error); }
  render() {
    if (this.state.failed) return <main className="min-h-screen grid place-items-center p-6"><div role="alert" className="text-center"><h1 className="text-lg font-bold">Something went wrong</h1><p className="text-sm text-gray-600">Reload to continue. Pending local drafts are retained.</p><button className="mt-4 rounded-xl bg-blue-600 px-4 py-2 text-white" onClick={() => window.location.reload()}>Reload</button></div></main>;
    return this.props.children;
  }
}
