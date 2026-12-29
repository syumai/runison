import javascript from "devicon/icons/javascript/javascript-original.svg";
import typescript from "devicon/icons/typescript/typescript-original.svg";
import python from "devicon/icons/python/python-original.svg";
import ruby from "devicon/icons/ruby/ruby-original.svg";
import php from "devicon/icons/php/php-original.svg";
import perl from "devicon/icons/perl/perl-original.svg";
import type { Language } from "../shared/languages.ts";
const logos = { javascript, typescript, python, ruby, perl, php };
export function Logo({ language }: { language: Language }) {
  return <img className={"logo " + language} alt="" src={logos[language]} />;
}
