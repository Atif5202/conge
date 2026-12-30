import { Component, type ReactNode } from 'react';
import { Button } from './Button';
import { ActionIcon } from './ActionIcon';

function isChunkLoadError(error: Error | null): boolean {
  if (!error) return false;
  const message = error.message || '';
  return (
    /Failed to fetch dynamically imported module/i.test(message) ||
    /Loading chunk [\d]+ failed/i.test(message) ||
    /Importing a module script failed/i.test(message)
  );
}

export class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; isChunkError: boolean }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, isChunkError: false };
  }

  static getDerivedStateFromError(error: Error): { hasError: boolean; isChunkError: boolean } {
    return { hasError: true, isChunkError: isChunkLoadError(error) };
  }

  private handleReload = () => {
    if (this.state.isChunkError) {
      window.location.reload();
      return;
    }
    this.setState({ hasError: false, isChunkError: false });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[var(--bg-outer)] p-6">
          <div className="max-w-md rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-center space-y-3 shadow-lg">
            <h1 className="text-base font-semibold text-[var(--text-primary)]">
              Une erreur d&apos;affichage est survenue
            </h1>
            {this.state.isChunkError ? (
              <p className="text-xs text-[var(--text-secondary)]">
                Un module de l&apos;application n&apos;a pas pu être chargé. Rechargez la page pour continuer.
              </p>
            ) : null}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <Button icon={<ActionIcon name="retry" />} onClick={this.handleReload}>
                {this.state.isChunkError ? 'Recharger la page' : 'Recharger la vue'}
              </Button>
              {!this.state.isChunkError ? (
                <Button icon={<ActionIcon name="retry" />} variant="secondary" onClick={() => window.location.reload()}>
                  Actualiser
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
