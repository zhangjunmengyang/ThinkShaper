"""Behavioral checks for document parsing, references and safe rendering."""
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unittest

import blueprint as bp


class BlueprintTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.source = self.root / "文字 主记录.md"
        self.original = (bp.ROOT / "examples/sayver.md").read_text(encoding="utf-8")
        self.source.write_text(self.original, encoding="utf-8")

    def write(self, value):
        self.source.write_text(value, encoding="utf-8")

    def test_same_source_projection_and_narrative(self):
        page, model = bp.build(self.source, self.root / "view")
        data = json.loads(model.read_text())
        self.assertEqual(data["markdown"], self.original)
        self.assertEqual(data["source"]["sha256"], hashlib.sha256(self.original.encode()).hexdigest())
        self.assertEqual(len(data["nodes"]), 17)
        self.assertIn("Discord 在本例中", page.read_text())
        self.assertFalse(any(node.get("planned_on") for node in data["nodes"]))
        old_source = self.source.read_bytes()
        bp.build(self.source, self.root / "view")
        self.assertEqual(self.source.read_bytes(), old_source)

    def test_related_feedback_cycle_allowed_required_cycle_rejected(self):
        # Existing related references form feedback loops; parsing must permit them.
        bp.parse(self.source)
        text = self.original.replace("| 前置节点 | SEED-05 |", "| 前置节点 | SEED-03 |")
        self.write(text)
        with self.assertRaisesRegex(bp.Invalid, "循环"):
            bp.parse(self.source)

    def test_broken_reference_and_collision(self):
        self.write(self.original.replace("| 前置节点 | XHS-02 |", "| 前置节点 | MISSING |"))
        with self.assertRaisesRegex(bp.Invalid, "引用无效"):
            bp.parse(self.source)
        self.write(self.original.replace("| 位置 | 2 |", "| 位置 | 1 |"))
        with self.assertRaisesRegex(bp.Invalid, "相同位置"):
            bp.parse(self.source)

    def test_evidence_is_required_for_completion_and_decision(self):
        self.write(self.original.replace("| 状态 | 建议 |", "| 状态 | 已完成 |", 1))
        with self.assertRaisesRegex(bp.Invalid, "缺少证据"):
            bp.parse(self.source)
        self.write(self.original.replace("| 判断 | 未判断 |", "| 判断 | 继续 |", 1))
        with self.assertRaisesRegex(bp.Invalid, "需要证据"):
            bp.parse(self.source)

    def test_unknown_duplicate_unclosed_and_invalid_date(self):
        for bad in [
            self.original.replace("| 名称 | Sayver |", "| 名称 | Sayver |\n| 无此字段 | value |"),
            self.original.replace("| 名称 | Sayver |", "| 名称 | Sayver |\n| 名称 | again |"),
            self.original.replace("<!-- /blueprint -->", "", 1),
            self.original.replace("2026-11-23", "2026-02-30"),
        ]:
            self.write(bad)
            with self.assertRaises(bp.Invalid):
                bp.parse(self.source)

    def test_code_examples_do_not_become_live_blocks(self):
        code = "\n```markdown\n<!-- blueprint:brand SAYVER -->\n| 名称 | example |\n<!-- /blueprint -->\n```\n"
        self.write(self.original + code)
        self.assertEqual(len(bp.parse(self.source)["nodes"]), 17)

    def test_raw_html_script_terminators_and_template_tokens_are_inert(self):
        payload = '</script><script>window.PWNED=1</script>'
        self.write(self.original.replace("| 名称 | Sayver |", "| 名称 | " + payload + " |") + '\n<img src=x onerror="window.PWNED=2">\n__BLUEPRINT_DATA__\n')
        page, _ = bp.build(self.source, self.root / "view")
        content = page.read_text()
        self.assertNotIn(payload, content)
        self.assertIn("&lt;img", content)
        self.assertIn("__BLUEPRINT_DATA__", content)
        embedded = re.search(r'<script type="application/json" id="blueprint-data">(.*?)</script>', content, re.S).group(1)
        self.assertEqual(json.loads(embedded)["brand"]["name"], payload)

    def test_link_policy_and_source_relative_resolution(self):
        for url in ["javascript:alert(1)", "data:text/html,hello", "//evil.example", "java%0ascript:alert(1)", "\\\\evil.example"]:
            self.assertIsNone(bp.safe_href(url, self.source, self.root / "view"))
        self.assertEqual(bp.safe_href("evidence/report.md", self.source, self.root / "view"), "../evidence/report.md")
        self.assertEqual(bp.safe_href("https://example.com/a", self.source, self.root / "view"), "https://example.com/a")

    def test_invalid_input_and_handwritten_outputs_are_preserved(self):
        output = self.root / "view"
        self.write(self.original.replace("| 泳道 | xhs |", "| 泳道 | missing |", 1))
        with self.assertRaises(bp.Invalid):
            bp.build(self.source, output)
        self.assertFalse(output.exists())
        self.write(self.original)
        output.mkdir()
        handwritten = output / "blueprint.html"
        handwritten.write_text("User content")
        with self.assertRaisesRegex(bp.Invalid, "拒绝覆盖"):
            bp.build(self.source, output)
        self.assertEqual(handwritten.read_text(), "User content")
        self.assertFalse((output / "blueprint.json").exists())

    def test_init_requires_explicit_date_and_never_overwrites(self):
        destination = self.root / "new.md"
        args = [sys.executable, str(bp.ROOT / "scripts/blueprint.py"), "init", str(destination), "--brand", "A|B", "--date", "2026-11-23"]
        first = subprocess.run(args, capture_output=True)
        self.assertEqual(first.returncode, 0, first.stderr)
        self.assertEqual(bp.parse(destination)["brand"]["name"], "A|B")
        before = destination.read_bytes()
        second = subprocess.run(args, capture_output=True)
        self.assertNotEqual(second.returncode, 0)
        self.assertEqual(destination.read_bytes(), before)


if __name__ == "__main__":
    unittest.main()
