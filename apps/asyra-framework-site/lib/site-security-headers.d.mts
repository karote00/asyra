export function siteSecurityHeaders(
  environment?: Readonly<Record<string, string | undefined>>
): { key: string; value: string }[]

export const blogConnectPolicy: string

export function blogDocumentHeaders(
  environment?: Readonly<Record<string, string | undefined>>
): { source: string; headers: ReturnType<typeof siteSecurityHeaders> }[]
