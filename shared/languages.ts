export const languages = {
  javascript: {
    name: "JavaScript",
    extension: "js",
    binding: "JAVASCRIPT",
    sample: 'const message = "Hello, Runison!";\nconsole.log(message);\n',
  },
  python: {
    name: "Python",
    extension: "py",
    binding: "PYTHON",
    sample: 'message = "Hello, Runison!"\nprint(message)\n',
  },
  ruby: {
    name: "Ruby",
    extension: "rb",
    binding: "RUBY",
    sample: 'message = "Hello, Runison!"\nputs message\n',
  },
  perl: {
    name: "Perl",
    extension: "pl",
    binding: "PERL",
    sample: 'my $message = "Hello, Runison!";\nprint "$message\\n";\nundef;\n',
  },
} as const;
export type Language = keyof typeof languages;
export function isLanguage(value: unknown): value is Language {
  return typeof value === "string" && Object.hasOwn(languages, value);
}
export function validRoomId(id: string) {
  return (
    id.length > 0 &&
    id.length <= 20 &&
    !/[\/\\?#\x00-\x1f]/.test(id) &&
    id !== "." &&
    id !== ".."
  );
}
