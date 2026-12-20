export type EnvironmentKind = 'sea' | 'forest'

/** Explicit URL parameter keeps the chosen environment across refreshes. */
export function initialEnvironment(options: URLSearchParams): EnvironmentKind {
  return options.get('environment') === 'forest' ? 'forest' : 'sea'
}

export function chooseEnvironment(environment: EnvironmentKind) {
  const url = new URL(location.href)
  url.searchParams.set('environment', environment)
  history.replaceState(history.state, '', url)
}
