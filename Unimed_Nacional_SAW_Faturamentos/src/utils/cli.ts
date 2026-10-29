export function getCompanyArg(): string | null {
  const args = process.argv.slice(2);

  for (const arg of args) {
    if (arg.startsWith('--company=')) {
      return arg.split('=')[1] || null;
    }
    if (arg === '--company' || arg === '-c') {
      const index = args.indexOf(arg);
      return args[index + 1] || null;
    }
  }

  return null;
}
