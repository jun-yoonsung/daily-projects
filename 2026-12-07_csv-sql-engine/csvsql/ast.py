"""AST 노드 정의. pos 는 비교(동등성)에서 제외해 '같은 식' 판정에 쓰지 않는다."""
from dataclasses import dataclass, field
from typing import Optional


@dataclass
class Node:
    pass


@dataclass
class Literal(Node):
    value: object
    pos: int = field(default=-1, compare=False)


@dataclass
class Column(Node):
    name: str
    table: Optional[str] = None
    pos: int = field(default=-1, compare=False)


@dataclass
class Star(Node):
    pos: int = field(default=-1, compare=False)


@dataclass
class Unary(Node):
    op: str          # '-', '+', 'NOT'
    operand: Node
    pos: int = field(default=-1, compare=False)


@dataclass
class Binary(Node):
    op: str          # + - * / % || = != < <= > >= AND OR IS ISNOT
    left: Node
    right: Node
    pos: int = field(default=-1, compare=False)


@dataclass
class Func(Node):
    name: str        # 대문자 스칼라 함수명
    args: list
    pos: int = field(default=-1, compare=False)


@dataclass
class Agg(Node):
    name: str        # COUNT SUM AVG MIN MAX
    arg: Optional[Node]  # COUNT(*) 이면 None
    distinct: bool = False
    pos: int = field(default=-1, compare=False)


@dataclass
class InList(Node):
    expr: Node
    items: list
    negated: bool = False
    pos: int = field(default=-1, compare=False)


@dataclass
class Between(Node):
    expr: Node
    low: Node
    high: Node
    negated: bool = False
    pos: int = field(default=-1, compare=False)


@dataclass
class Like(Node):
    expr: Node
    pattern: Node
    negated: bool = False
    pos: int = field(default=-1, compare=False)


@dataclass
class IsNull(Node):
    expr: Node
    negated: bool = False
    pos: int = field(default=-1, compare=False)


@dataclass
class Case(Node):
    base: Optional[Node]
    whens: list      # [(조건, 결과), ...]
    default: Optional[Node]
    pos: int = field(default=-1, compare=False)


@dataclass
class ResultColumn:
    expr: Node
    alias: Optional[str]
    text: str        # 질의에 쓰인 원문 (출력 컬럼 이름에 사용)


@dataclass
class OrderItem:
    expr: Node
    desc: bool = False


@dataclass
class TableRef:
    name: str
    alias: Optional[str] = None
    pos: int = -1


@dataclass
class Select:
    columns: list                    # [ResultColumn]
    distinct: bool = False
    table: Optional[TableRef] = None
    where: Optional[Node] = None
    group_by: list = field(default_factory=list)
    having: Optional[Node] = None
    order_by: list = field(default_factory=list)   # [OrderItem]
    limit: Optional[int] = None
    offset: int = 0


def children(node):
    """식 노드의 하위 노드 목록."""
    if isinstance(node, Unary):
        return [node.operand]
    if isinstance(node, Binary):
        return [node.left, node.right]
    if isinstance(node, Func):
        return list(node.args)
    if isinstance(node, Agg):
        return [node.arg] if node.arg is not None else []
    if isinstance(node, InList):
        return [node.expr] + list(node.items)
    if isinstance(node, Between):
        return [node.expr, node.low, node.high]
    if isinstance(node, Like):
        return [node.expr, node.pattern]
    if isinstance(node, IsNull):
        return [node.expr]
    if isinstance(node, Case):
        out = [node.base] if node.base is not None else []
        for cond, res in node.whens:
            out += [cond, res]
        if node.default is not None:
            out.append(node.default)
        return out
    return []


def walk(node):
    yield node
    for c in children(node):
        yield from walk(c)
