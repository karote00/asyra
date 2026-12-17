export function safePath(file) {
  return (
    typeof file === 'string' &&
    file.length > 0 &&
    !file.includes('\\') &&
    !file
      .split('/')
      .some(
        (part) =>
          !part ||
          part === '.' ||
          part === '..' ||
          part.toLowerCase() === '.git'
      ) &&
    ![...file].some(
      (char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127
    )
  )
}
