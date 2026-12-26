export const languages = {
  javascript: {
    name: "JavaScript",
    binding: "JAVASCRIPT",
    sample: 'const message = "Hello, Runison!";\nconsole.log(message);\n',
  },
  typescript: {
    name: "TypeScript",
    binding: "JAVASCRIPT",
    sample:
      'interface User { name: string }\n\nconst greet = (user: User) => `Hello, ${user.name}!`;\n//    ^?\nconsole.log(greet({ name: "Runison" }));\n',
  },
  python: {
    name: "Python",
    binding: "PYTHON",
    sample: 'message = "Hello, Runison!"\nprint(message)\n',
  },
  ruby: {
    name: "Ruby",
    binding: "RUBY",
    sample: 'message = "Hello, Runison!"\nputs message\n',
  },
  perl: {
    name: "Perl",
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
