import assert from "node:assert/strict";
import test from "node:test";

import { parse } from "smol-toml";

import {
  frontmatterIdentity,
  tomlIdentity,
} from "../src/lifecycle/native-identity";

test("reads escaped TOML basic strings", () => {
  assert.equal(
    tomlIdentity(Buffer.from('name = "API \\"reviewer\\""\n'), "name"),
    'API "reviewer"',
  );
  assert.equal(
    tomlIdentity(Buffer.from('name = "a' + "\\\\" + '"\n'), "name"),
    "a\\",
  );
});

test("reads escaped quote and quote runs in multiline TOML strings", () => {
  assert.equal(
    tomlIdentity(
      Buffer.from('name = """alpha' + '\\"' + '""omega""""\n'),
      "name",
    ),
    'alpha"""omega"',
  );
  assert.throws(
    () => tomlIdentity(Buffer.from('name = """a""""""\n'), "name"),
    /Cannot parse TOML identity scalar/,
  );
});

test("reads TOML literal strings without interpreting escapes", () => {
  assert.equal(
    tomlIdentity(Buffer.from(String.raw`name = 'C:\path'`), "name"),
    String.raw`C:\path`,
  );
});

test("rejects unterminated TOML identity strings", () => {
  assert.throws(
    () => tomlIdentity(Buffer.from('name = "unterminated'), "name"),
    /Cannot parse TOML identity scalar/,
  );
  assert.throws(
    () => tomlIdentity(Buffer.from('name = "line\nbreak"'), "name"),
    /Cannot parse TOML identity scalar/,
  );
});

test("rejects trailing TOML garbage but permits comments", () => {
  assert.throws(
    () => tomlIdentity(Buffer.from('name = "x" y'), "name"),
    /Cannot parse TOML identity scalar/,
  );
  assert.equal(tomlIdentity(Buffer.from('name = "x" # comment'), "name"), "x");
});

test("matches the TOML parser oracle for supported string forms", () => {
  const corpus = [
    'name = "plain"',
    String.raw`name = "escaped \"quote\""`,
    String.raw`name = "slash \\"`,
    String.raw`name = "tab\tname"`,
    String.raw`name = "line\nname"`,
    String.raw`name = "\u00e9"`,
    String.raw`name = "\U0001F680"`,
    'name = "hash # value" # comment',
    `name = 'literal " quote'`,
    String.raw`name = 'C:\path'`,
    'name = """one line"""',
    'name = """\nfirst\nsecond\n"""',
    'name = """first \\\n  second"""',
    "name = '''\nfirst\nsecond'''",
    'name = """a""""',
    'name = """a"""""',
    "name = '''a''''",
  ];

  assert.ok(corpus.length >= 15);
  for (const source of corpus) {
    const expected = (parse(source) as Record<string, unknown>).name;
    assert.equal(tomlIdentity(Buffer.from(source), "name"), expected, source);
  }
});

test("reads bare and quoted YAML identity keys", () => {
  assert.equal(
    frontmatterIdentity(Buffer.from('---\n"name": coordinator\n---\n'), "name"),
    "coordinator",
  );
  assert.equal(
    frontmatterIdentity(Buffer.from("---\n'name': coordinator\n---\n"), "name"),
    "coordinator",
  );
  assert.equal(
    frontmatterIdentity(
      Buffer.from("---\nname:\n  coordinator\n---\n"),
      "name",
    ),
    "coordinator",
  );
});

test("rejects unsupported YAML identity key forms", () => {
  assert.throws(
    () =>
      frontmatterIdentity(Buffer.from('---\n"na\\u006de": x\n---\n'), "name"),
    /Cannot parse native name frontmatter key/,
  );
  assert.throws(
    () => frontmatterIdentity(Buffer.from("---\n'na''me': x\n---\n"), "name"),
    /Cannot parse native name frontmatter key/,
  );
  assert.throws(
    () => frontmatterIdentity(Buffer.from("---\n? name\n---\n"), "name"),
    /Cannot parse native name frontmatter structure/,
  );
});

test("rejects duplicate YAML identity keys", () => {
  assert.throws(
    () =>
      frontmatterIdentity(
        Buffer.from('---\nname: coordinator\n"name": other\n---\n'),
        "name",
      ),
    /Cannot parse native name frontmatter structure/,
  );
});

test("continues to reject block and structured YAML identity values", () => {
  assert.throws(
    () =>
      frontmatterIdentity(
        Buffer.from("---\nname: >\n  coordinator\n---\n"),
        "name",
      ),
    /Cannot parse native name frontmatter scalar/,
  );
  assert.throws(
    () => frontmatterIdentity(Buffer.from("---\n<<: *base\n---\n"), "name"),
    /Cannot parse native name frontmatter structure/,
  );
  assert.throws(
    () =>
      frontmatterIdentity(
        Buffer.from("---\n{name: coordinator}\n---\n"),
        "name",
      ),
    /Cannot parse native name frontmatter structure/,
  );
});
