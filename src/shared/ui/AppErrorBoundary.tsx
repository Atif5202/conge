import { Component, type ReactNode } from 'react';
import { Button } from './Button';
import { ActionIcon } from './ActionIcon';

export class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[var(--bg-outer)] p-6">
          <div className="max-w-md rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-center space-y-3 shadow-lg">
            <h1 className="text-base font-semibold text-[var(--text-primary)]">
              Une erreur d&apos;affichage est survenue
            </h1>
            <Button icon={<ActionIcon name="retry" />} onClick={() => this.setState({ hasError: false })}>Recharger la vue</Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
