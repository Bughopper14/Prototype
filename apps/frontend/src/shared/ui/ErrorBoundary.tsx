/** Catches a crash while a screen renders and shows the "screen could not be displayed" error screen instead of a blank page. */
import {Component, type ErrorInfo, type ReactNode} from 'react';
import {ErrorPage} from './ErrorPage';

export class ErrorBoundary extends Component<{children: ReactNode; resetKey?: string}, {failed: boolean}> {
  state = {failed: false};

  /** Leaving the screen (any navigation) clears the crash, so "Go back" and the links work again. */
  componentDidUpdate(prev: {resetKey?: string}) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({failed: false});
  }

  static getDerivedStateFromError() {
    return {failed: true};
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // client-log.ts sends console.error to the server log
    console.error('Screen crashed:', error.message, info.componentStack?.split('\n')[1]?.trim() ?? '');
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <ErrorPage kind="screen-crashed" onRetry={() => window.location.reload()} />;
  }
}
