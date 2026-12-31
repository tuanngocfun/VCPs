"""Leash 2 syntax and type checking. No target-language expressions in the AST."""
import json
import re
from dataclasses import dataclass, field


class Error(ValueError):
    pass


@dataclass(frozen=True)
class Token:
    text: str
    line: int
    column: int

    def fail(self, message):
        raise Error(f"{self.line}:{self.column}: {message}")


@dataclass
class Expr:
    tag: str
    token: Token
    args: list = field(default_factory=list)
    binding: str = ""


@dataclass
class Stmt:
    tag: str
    token: Token
    parts: tuple
    binding: str = ""


@dataclass
class Function:
    name: Token
    params: list
    result: str
    body: list


@dataclass
class Program:
    budget: int
    uses: set
    arrays: dict
    filters: set
    functions: dict


TOKEN = re.compile(
    r'\s+|//[^\n]*|"(?:[^"\\\n]|\\.)*"|[a-zA-Z_][a-zA-Z_0-9]*|[0-9]+|'
    r'->|==|!=|<=|>=|&&|\|\||[{}\[\]():,;+\-*/%=!<>]'
)
PRECEDENCE = {"||": 1, "&&": 2, "==": 3, "!=": 3,
              "<": 4, "<=": 4, ">": 4, ">=": 4,
              "+": 5, "-": 5, "*": 6, "/": 6, "%": 6}
BUILTINS = {"read": ("input", ()), "write": ("output", ("int",)),
            "print": ("output", ("int",)), "say": ("output", ("string",)),
            "pid": ("system", ()), "wait": ("system", ())}
RESERVED = set("fn if else return while use let array budget int bool true false filter".split()) | set(BUILTINS)


def lex(text):
    line = 0
    for line, row in enumerate(text.split("\n"), 1):
        pos = 0
        while pos < len(row):
            match = TOKEN.match(row, pos)
            if not match:
                Token("", line, pos + 1).fail("unexpected character")
            word = match[0]
            if not word.isspace() and not word.startswith("//"):
                yield Token(word, line, pos + 1)
            pos = match.end()
    yield Token("<end>", line + 1, 1)


class Parser:
    def __init__(self, text):
        self.tokens = iter(lex(text))
        self.current = next(self.tokens)

    def take(self, expected=None):
        t = self.current
        if expected is not None and t.text != expected:
            t.fail(f"expected '{expected}', got '{t.text}'")
        if t.text == "<end>":
            t.fail("unexpected end of program")
        self.current = next(self.tokens)
        return t

    def accept(self, word):
        if self.current.text == word:
            return self.take()
        return None

    def name(self):
        token = self.take()
        if not re.fullmatch("[a-zA-Z_][a-zA-Z_0-9]*", token.text) or token.text in RESERVED:
            token.fail("expected a non-reserved identifier")
        return token

    def type_name(self):
        if self.current.text not in ("int", "bool"):
            self.current.fail("expected int or bool")
        return self.take().text

    def size(self, high):
        t = self.take()
        if not re.fullmatch("[1-9][0-9]{0,12}", t.text) or int(t.text) > high:
            t.fail(f"expected an integer between 1 and {high}")
        return int(t.text)

    def program(self):
        self.take("budget")
        p = Program(self.size(10**12), set(), {}, set(), {})
        self.take(";")
        names = set()
        while self.current.text != "<end>":
            keyword = self.take()
            if keyword.text == "use":
                cap = self.take()
                if cap.text not in ("input", "output", "system") or cap.text in p.uses:
                    cap.fail("invalid or duplicate capability")
                p.uses.add(cap.text)
                self.take(";")
                continue
            if keyword.text not in ("filter", "array", "fn"):
                keyword.fail("expected a declaration")
            name = self.name()
            if name.text in names:
                name.fail("duplicate global name")
            names.add(name.text)
            if keyword.text == "array":
                self.take("[")
                p.arrays[name.text] = self.size(16_777_216)
                if sum(p.arrays.values()) > 16_777_216:
                    name.fail("total array capacity exceeds 16,777,216 elements")
                self.take("]")
                self.take(";")
            elif keyword.text == "filter":
                p.filters.add(name.text)
                self.take(";")
            else:
                self.take("(")
                params = []
                if self.current.text != ")":
                    while True:
                        param = self.name()
                        self.take(":")
                        params.append((param, self.type_name()))
                        if not self.accept(","):
                            break
                self.take(")")
                self.take("->")
                result = self.type_name()
                p.functions[name.text] = Function(name, params, result, self.block())
        main = p.functions.get("main")
        if not main or main.params or main.result != "int":
            self.current.fail("expected fn main() -> int")
        return p

    def block(self):
        self.take("{")
        body = []
        while not self.accept("}"):
            body.append(self.statement())
        return body

    def statement(self):
        t = self.current
        if self.accept("if"):
            self.take("(")
            condition = self.expr()
            self.take(")")
            then = self.block()
            other = self.block() if self.accept("else") else []
            return Stmt("if", t, (condition, then, other))
        if self.accept("while"):
            self.take("(")
            condition = self.expr()
            self.take(")")
            return Stmt("while", t, (condition, self.block()))
        if self.accept("return"):
            stmt = Stmt("return", t, (self.expr(),))
        elif self.accept("let"):
            name = self.name()
            self.take(":")
            kind = self.type_name()
            self.take("=")
            stmt = Stmt("let", name, (kind, self.expr()))
        else:
            target = self.expr()
            if self.accept("="):
                if target.tag not in ("var", "index"):
                    t.fail("expected writable variable or array element")
                stmt = Stmt("set", t, (target, self.expr()))
            elif target.tag == "call":
                stmt = Stmt("call", t, (target,))
            else:
                t.fail("expected assignment or function call")
        self.take(";")
        return stmt

    def expr(self, floor=1):
        t = self.take()
        if t.text == "(":
            left = self.expr()
            self.take(")")
        elif t.text in ("!", "-"):
            if t.text == "-" and self.current.text == "9223372036854775808":
                self.take()
                left = Expr("int", t, binding="-9223372036854775808")
            else:
                left = Expr("unary", t, [self.expr(7)])
        elif t.text.isdigit():
            if len(t.text) > 19 or int(t.text) >= 2**63:
                t.fail("integer outside int64")
            left = Expr("int", t, binding=str(int(t.text)))
        elif t.text in ("true", "false"):
            left = Expr("bool", t)
        elif t.text.startswith('"'):
            try:
                s = json.loads(t.text)
            except ValueError:
                t.fail("invalid string escape")
            if not s.isascii() or "\x00" in s:
                t.fail("expected ASCII text without NUL")
            left = Expr("string", t, binding=s)
        elif re.fullmatch("[a-zA-Z_][a-zA-Z_0-9]*", t.text):
            if self.accept("("):
                args = []
                if self.current.text != ")":
                    while True:
                        args.append(self.expr())
                        if not self.accept(","):
                            break
                self.take(")")
                left = Expr("call", t, args)
            elif self.accept("["):
                left = Expr("index", t, [self.expr()])
                self.take("]")
            else:
                left = Expr("var", t)
        else:
            t.fail("expected expression")
        while PRECEDENCE.get(self.current.text, 0) >= floor:
            op = self.take()
            left = Expr("binary", op, [left, self.expr(PRECEDENCE[op.text] + 1)])
        return left


def symbol(token):
    return f"v_{token.line}_{token.column}"


class Checker:
    def __init__(self, program):
        self.p = program

    def check(self):
        for fn in self.p.functions.values():
            parameters = {}
            for t, kind in fn.params:
                if t.text in parameters:
                    t.fail("duplicate parameter")
                parameters[t.text] = (kind, symbol(t))
            if not self.block(fn.body, parameters, fn.result):
                fn.name.fail("function can finish without returning")

    def block(self, body, outer, result):
        scope = dict(outer)
        returns = False
        for s in body:
            if returns:
                s.token.fail("unreachable statement")
            a = s.parts
            if s.tag == "let":
                if s.token.text in scope:
                    s.token.fail("local already in scope")
                self.expr(a[1], scope, a[0])
                s.binding = symbol(s.token)
                scope[s.token.text] = (a[0], s.binding)
            elif s.tag == "set":
                self.expr(a[1], scope, self.expr(a[0], scope))
            elif s.tag == "return":
                self.expr(a[0], scope, result)
                returns = True
            elif s.tag == "call":
                self.expr(a[0], scope)
            else:
                self.expr(a[0], scope, "bool")
                left = self.block(a[1], scope, result)
                if s.tag == "if":
                    right = self.block(a[2], scope, result)
                    returns = left and right
        return returns

    def expr(self, e, scope, expected=None):
        t, a = e.token, e.args
        op = t.text
        if e.tag == "var":
            if op not in scope:
                t.fail("unknown local " + op)
            kind, e.binding = scope[op]
        elif e.tag == "index":
            if op not in self.p.arrays:
                t.fail("unknown array " + op)
            self.expr(a[0], scope, "int")
            kind = "int"
        elif e.tag == "call":
            if op in BUILTINS:
                effect, inputs = BUILTINS[op]
                if effect not in self.p.uses:
                    t.fail(f"{op} requires 'use {effect};'")
                kind = "int"
            elif op in self.p.filters:
                inputs, kind = ("int",), "int"
            elif op in self.p.functions:
                fn = self.p.functions[op]
                inputs, kind = [k for _, k in fn.params], fn.result
            else:
                t.fail("unknown function " + op)
            if len(inputs) != len(a):
                t.fail("wrong argument count for " + op)
            for arg, typ in zip(a, inputs):
                self.expr(arg, scope, typ)
        elif e.tag == "unary":
            kind = "bool" if op == "!" else "int"
            self.expr(a[0], scope, kind)
        elif e.tag == "binary":
            if op in ("==", "!="):
                same = self.expr(a[0], scope)
                if same == "string":
                    t.fail("strings are only allowed in say")
                self.expr(a[1], scope, same)
                kind = "bool"
            else:
                for arg in a:
                    self.expr(arg, scope, "bool" if op in ("&&", "||") else "int")
                kind = "int" if op in ("+", "-", "*", "/", "%") else "bool"
        else:
            kind = e.tag
        if expected and expected != kind:
            t.fail(f"expected {expected}, found {kind}")
        return kind
