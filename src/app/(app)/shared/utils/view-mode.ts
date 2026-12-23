export type ViewMode = 'simple' | 'expert';

export const EXPERT_VIEW_MIN_WIDTH = 1024;

export const resolveViewMode = ({
  clientEnabled,
  signedIn,
  computer,
}: {
  clientEnabled: boolean;
  signedIn: boolean;
  computer: boolean;
}): ViewMode => (clientEnabled && signedIn && computer ? 'expert' : 'simple');
