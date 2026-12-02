/** Display inference only: email remains the identity used for authorization. */
export function workspaceDisplayName(email: string, profileName?: string): string {
  if (typeof profileName === 'string' && profileName.trim()) return profileName.trim().slice(0, 120)
  const [local, domain] = email.trim().split('@')
  if (['uni.pe', 'uni.edu.pe'].includes(domain?.toLowerCase())) {
    const match = /^([\p{L}-]+)\.([\p{L}-]+)\.([\p{L}])$/u.exec(local.toLowerCase())
    const title = (word: string) => word.split('-').map(part => part.charAt(0).toLocaleUpperCase('es') + part.slice(1)).join('-')
    if (match) return `${title(match[1])} ${title(match[2])} ${title(match[3])}.`
  }
  return local || email
}
