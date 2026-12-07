#!/usr/bin/env python3
"""Render a brand blueprint from its readable Markdown source. Standard library only."""
from __future__ import annotations

import argparse
import hashlib
import html
import json
import os
from pathlib import Path
import re
import tempfile
from urllib.parse import quote, unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
FIELDS = json.loads((ROOT / "assets/fields.json").read_text(encoding="utf-8"))
MARKER = "<!-- brand-blueprint:generated v1 -->"
START = re.compile(r"^<!-- blueprint:(brand|lane|node) ([A-Za-z0-9_-]+) -->$")
END = "<!-- /blueprint -->"
LINK = re.compile(r"\[([^\]\n]+)\]\(([^\s)]+)\)")


class Invalid(ValueError):
    pass


def need(condition, message):
    if not condition:
        raise Invalid(message)


def cells(line):
    parts = re.split(r"(?<!\\)\|", line.strip()[1:-1])
    return [x.strip().replace(r"\|", "|") for x in parts]


def enum(value, key):
    choices = FIELDS["enums"][key]
    inverse = {label: code for code, label in choices.items()}
    return inverse.get(value, value)


def ids(value):
    return [x for x in re.split(r"[,，\s]+", value.strip()) if x]


def valid_date(value):
    from datetime import date
    try:
        return bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", value)) and date.fromisoformat(value) is not None
    except ValueError:
        return False


def parse(source: Path):
    raw = source.read_bytes().decode("utf-8")
    objects, seen, current, fenced = [], set(), None, False
    for number, line in enumerate(raw.splitlines(), 1):
        stripped = line.strip()
        if stripped.startswith("```") and current is None:
            fenced = not fenced
            continue
        if fenced:
            continue
        match = START.fullmatch(stripped)
        if match:
            need(current is None, f"第 {number} 行：区块不能嵌套")
            kind, identity = match.groups()
            need(identity not in seen, f"重复编号：{identity}")
            seen.add(identity)
            current = {"type": kind, "id": identity, "line": number, "values": {}}
        elif stripped == END:
            need(current is not None, f"第 {number} 行：没有对应的区块起点")
            objects.append(current)
            current = None
        elif stripped.startswith("<!-- blueprint:"):
            raise Invalid(f"第 {number} 行：无效的区块标记")
        elif current is not None:
            if not stripped:
                continue
            need(stripped.startswith("|") and stripped.endswith("|"), f"第 {number} 行：区块内只接受两列表格")
            pair = cells(stripped)
            need(len(pair) == 2, f"第 {number} 行：需要两列，值内竖线应转义")
            if pair == ["字段", "值"] or all(re.fullmatch(r":?-{3,}:?", x) for x in pair):
                continue
            key, value = pair
            spec = FIELDS["objects"][current["type"]]
            need(key in spec["fields"], f"第 {number} 行：未知字段 {key}，自由说明请写到块外")
            need(key not in current["values"], f"第 {number} 行：重复字段 {key}")
            current["values"][key] = value
    need(current is None, "有未结束的蓝图区块")
    groups = {"brand": [], "lane": [], "node": []}
    for obj in objects:
        spec = FIELDS["objects"][obj["type"]]
        for key in spec["required"]:
            need(bool(obj["values"].get(key)), f"{obj['id']} 缺少 {key}")
        item = {"id": obj["id"], "source_line": obj["line"]}
        item.update({spec["fields"][key]: value for key, value in obj["values"].items()})
        groups[obj["type"]].append(item)
    need(len(groups["brand"]) == 1, "需要且只能有一个品牌区块")
    need(bool(groups["lane"]), "至少需要一个泳道")
    need(bool(groups["node"]), "至少需要一个节点")
    brand = groups["brand"][0]
    need(valid_date(brand["updated"]), "品牌更新日期必须为有效的 YYYY-MM-DD")
    lane_ids, orders = set(), set()
    for lane in groups["lane"]:
        need(lane["order"].isdigit() and int(lane["order"]) > 0, f"{lane['id']} 顺序须为正整数")
        lane["order"] = int(lane["order"])
        need(lane["order"] not in orders, "泳道顺序不能重复")
        orders.add(lane["order"])
        lane_ids.add(lane["id"])
    nodes = {n["id"]: n for n in groups["node"]}
    positions = set()
    for node in nodes.values():
        name = node["id"]
        need(node["lane"] in lane_ids, f"{name} 引用了不存在的泳道")
        need(node["slot"].isdigit() and 1 <= int(node["slot"]) <= 100, f"{name} 位置须为 1–100 的整数")
        node["slot"] = int(node["slot"])
        location = (node["lane"], node["slot"])
        need(location not in positions, f"{name} 与同泳道其他节点占用相同位置")
        positions.add(location)
        for key in ("kind", "status", "decision"):
            node[key] = enum(node.get(key, "unreviewed"), key)
            need(node[key] in FIELDS["enums"][key], f"{name} 的 {key} 值无效")
        if node.get("planned_on"):
            need(valid_date(node["planned_on"]), f"{name} 的计划日期无效")
        if node["kind"] == "checkpoint":
            for key in ("trigger", "questions", "if_met", "if_not"):
                need(bool(node.get(key)), f"观察点 {name} 缺少 {key}")
        else:
            need(node["decision"] == "unreviewed", f"{name} 不是观察点，不能填写观察结论")
        if node["decision"] in ("proceed", "adjust", "hold"):
            need(bool(node.get("evidence")) and bool(node.get("decision_note")), f"{name} 的观察结论需要证据与判断说明")
        if node["status"] == "done":
            need(bool(node.get("evidence")), f"{name} 已完成但缺少证据")
        if node["status"] == "blocked":
            need(bool(node.get("decision_note")), f"{name} 受阻但缺少判断说明")
        for key in ("requires", "related"):
            node[key] = ids(node.get(key, ""))
            need(len(set(node[key])) == len(node[key]), f"{name} 的 {key} 有重复引用")
            for ref in node[key]:
                need(ref in nodes and ref != name, f"{name} 的 {key} 引用无效：{ref}")
    visiting, visited = set(), set()

    def visit(identity):
        need(identity not in visiting, f"前置依赖存在循环：{identity}")
        if identity in visited:
            return
        visiting.add(identity)
        for ref in nodes[identity]["requires"]:
            visit(ref)
        visiting.remove(identity)
        visited.add(identity)
    for identity in nodes:
        visit(identity)
    return {"generated_by": "brand-blueprint-v1", "schema_version": 1, "template_version": 1,
            "source": {"file": source.name, "sha256": hashlib.sha256(raw.encode()).hexdigest()},
            "brand": brand, "lanes": sorted(groups["lane"], key=lambda x: x["order"]),
            "nodes": list(nodes.values()), "labels": FIELDS["enums"], "markdown": raw}


def safe_href(target, source, output):
    """Permit ordinary document links, never active or embedded content URLs."""
    value = target.strip()
    decoded = unquote(value)
    if any(ord(ch) < 32 for ch in decoded) or "\\" in decoded:
        return None
    parsed = urlsplit(value)
    if parsed.scheme:
        return value if parsed.scheme.lower() in ("https", "http", "mailto") else None
    if parsed.netloc or value.startswith("//"):
        return None
    if value.startswith("#"):
        return value
    destination = (source.parent / unquote(parsed.path)).resolve()
    relative = quote(os.path.relpath(destination, output.resolve()), safe="/-._~")
    return relative + ("?" + parsed.query if parsed.query else "") + ("#" + parsed.fragment if parsed.fragment else "")


def inline(text, source, output):
    result, at = [], 0
    for match in LINK.finditer(text):
        result.append(html.escape(text[at:match.start()]))
        label, target = match.groups()
        href = safe_href(target, source, output)
        result.append(f'<a href="{html.escape(href, quote=True)}" target="_blank" rel="noopener noreferrer">{html.escape(label)}</a>' if href else html.escape(label + "（不支持的链接）"))
        at = match.end()
    result.append(html.escape(text[at:]))
    return "".join(result)


def markdown_html(text, source, output):
    """Small safe Markdown subset; raw HTML is always text, never executed."""
    lines = text.splitlines()
    result, paragraph, table, code = [], [], [], None
    heading_ids = {}

    def flush():
        if paragraph:
            result.append("<p>" + inline("\n".join(paragraph), source, output).replace("\n", "<br>") + "</p>")
            paragraph.clear()
        if table:
            rows = [cells(row) for row in table]
            rows = [row for row in rows if not all(re.fullmatch(r":?-{3,}:?", cell) for cell in row)]
            if rows:
                markup = []
                for index, row in enumerate(rows):
                    tag = "th" if index == 0 else "td"
                    markup.append("<tr>" + "".join(f"<{tag}>" + inline(value, source, output) + f"</{tag}>" for value in row) + "</tr>")
                result.append('<div class="text-table"><table>' + "".join(markup) + "</table></div>")
            table.clear()
    for line in lines:
        stripped = line.strip()
        if stripped.startswith("```"):
            if code is None:
                flush()
                code = []
            else:
                result.append("<pre><code>" + html.escape("\n".join(code)) + "</code></pre>")
                code = None
            continue
        if code is not None:
            code.append(line)
            continue
        marker = START.fullmatch(stripped)
        if marker or stripped == END:
            flush()
            if marker:
                result.append(f'<span id="{marker.group(2)}"></span>')
            continue
        if not stripped:
            flush()
        elif stripped.startswith("|") and stripped.endswith("|"):
            if paragraph:
                flush()
            table.append(stripped)
        elif re.match(r"^#{1,6} ", stripped):
            flush()
            level = min(len(stripped.split(" ", 1)[0]), 4)
            title = stripped.split(" ", 1)[1]
            base = re.sub(r"[^\w\s-]", "", title.lower()).replace(" ", "-")
            count = heading_ids.get(base, 0)
            heading_ids[base] = count + 1
            anchor = base + (f"-{count}" if count else "")
            result.append(f'<h{level} id="{html.escape(anchor, quote=True)}">' + inline(title, source, output) + f"</h{level}>")
        else:
            if table:
                flush()
            paragraph.append(line)
    flush()
    if code is not None:
        result.append("<pre><code>" + html.escape("\n".join(code)) + "</code></pre>")
    return "\n".join(result)


def write_atomic(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as file:
        name = file.name
        file.write(text)
    try:
        os.replace(name, path)
    finally:
        if os.path.exists(name):
            os.unlink(name)


def build(source, output):
    data = parse(source)
    output = output.resolve()
    html_path, json_path = output / "blueprint.html", output / "blueprint.json"
    need(source.resolve() not in (html_path, json_path), "生成物不能覆盖源文档")
    for path in (html_path, json_path):
        if path.exists():
            if path.suffix == ".html":
                need(path.read_text(encoding="utf-8").startswith(MARKER), f"拒绝覆盖手写文件：{path}")
            else:
                try:
                    old = json.loads(path.read_text(encoding="utf-8"))
                except (ValueError, UnicodeError):
                    old = {}
                need(isinstance(old, dict) and old.get("generated_by") == "brand-blueprint-v1", f"拒绝覆盖手写文件：{path}")
    projection = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    source_link = safe_href(source.name, source, output)
    # Link values are resolved relative to the Markdown, not the generated page.
    view = json.loads(projection)
    for node in view["nodes"]:
        node["resolved_links"] = [{"label": m[0], "href": safe_href(m[1], source, output)} for m in LINK.findall(node.get("links", ""))]
        node["resolved_links"] = [x for x in node["resolved_links"] if x["href"]]
    view["source"]["href"] = source_link
    source_url = view["brand"].get("source_url")
    view["brand"]["source_href"] = safe_href(source_url, source, output) if source_url else None
    embedded = json.dumps(view, ensure_ascii=False).replace("&", "\\u0026").replace("<", "\\u003c").replace(">", "\\u003e").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    template = (ROOT / "assets/blueprint.html").read_text(encoding="utf-8")
    for token in ("__BLUEPRINT_DATA__", "__BLUEPRINT_TEXT__", "__BLUEPRINT_TITLE__"):
        need(template.count(token) == 1, f"HTML 模板标记错误：{token}")
    replacements = {"__BLUEPRINT_TITLE__": html.escape(data["brand"]["name"]),
                    "__BLUEPRINT_TEXT__": markdown_html(data["markdown"], source, output),
                    "__BLUEPRINT_DATA__": embedded}
    page = re.sub(r"__BLUEPRINT_(?:TITLE|TEXT|DATA)__", lambda m: replacements[m.group()], template)
    write_atomic(json_path, projection)
    write_atomic(html_path, page)
    return html_path, json_path


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    commands = cli.add_subparsers(dest="command", required=True)
    init = commands.add_parser("init")
    init.add_argument("source", type=Path)
    init.add_argument("--brand", required=True)
    init.add_argument("--date", required=True, help="项目时区的当前日期 YYYY-MM-DD")
    validate = commands.add_parser("validate")
    validate.add_argument("source", type=Path)
    render = commands.add_parser("build")
    render.add_argument("source", type=Path)
    render.add_argument("--output", required=True, type=Path)
    args = cli.parse_args()
    try:
        if args.command == "init":
            need(valid_date(args.date), "--date 必须是有效 ISO 日期")
            need(bool(args.brand.strip()) and not any(c in args.brand for c in "\r\n"), "品牌名不能为空或包含换行")
            text = (ROOT / "assets/blueprint.md").read_text(encoding="utf-8")
            text = text.replace("| 名称 | 新品牌 |", "| 名称 | " + args.brand.replace("|", r"\|") + " |")
            text = text.replace("| 更新日期 | 2026-11-23 |", "| 更新日期 | " + args.date + " |")
            args.source.parent.mkdir(parents=True, exist_ok=True)
            with args.source.open("x", encoding="utf-8") as file:
                file.write(text)
            print(args.source.resolve())
        elif args.command == "validate":
            data = parse(args.source.resolve())
            print(f"有效：{len(data['lanes'])} 条泳道，{len(data['nodes'])} 个节点；未判断业务证据真伪。")
        else:
            for path in build(args.source.resolve(), args.output):
                print(path)
    except (Invalid, OSError, UnicodeError) as error:
        cli.exit(1, f"错误：{error}\n")


if __name__ == "__main__":
    main()
