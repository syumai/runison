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
  php: {
    name: "PHP",
    binding: "PHP",
    sample: `<?php
$name = "Runison";

echo <<<HTML
<style>
  body {
    font: 16px system-ui;
    padding: 1rem;
    color: #191d35;
  }
  button {
    background: #405bee;
    color: white;
    padding: .6rem 1rem;
    border: 0;
    border-radius: 8px;
    cursor: pointer;
  }
</style>
<h1>Hello, $name!</h1>
<button>Clicks: 0</button>
<script>
  let count = 0;
  const btn = document.querySelector("button");
  btn.onclick = () => {
    btn.textContent = "Clicks: " + ++count;
  };
</script>
HTML;
`,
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
