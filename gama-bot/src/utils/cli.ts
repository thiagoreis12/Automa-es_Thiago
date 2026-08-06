export function getArgValue(name: string): string | undefined {
  const prefix = `--${name}=`;
  const found = process.argv.find((arg) => arg.startsWith(prefix));
  return found ? found.slice(prefix.length) : undefined;
}

export function getCompanyArg(): string | undefined {
  return getArgValue('company');
}
