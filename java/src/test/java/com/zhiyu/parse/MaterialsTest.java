package com.zhiyu.parse;

import com.zhiyu.Problem;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayOutputStream;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.*;

/** Port of tests/test_server.py Materials. */
class MaterialsTest {

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> pages(Map<String, Object> result) {
        return (List<Map<String, Object>>) result.get("pages");
    }

    @SuppressWarnings("unchecked")
    private static List<String> warnings(Map<String, Object> result) {
        return (List<String>) result.get("warnings");
    }

    private static byte[] office(Map<String, String> files) throws Exception {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(buffer, StandardCharsets.UTF_8)) {
            zip.setMethod(ZipOutputStream.DEFLATED);
            for (Map.Entry<String, String> entry : files.entrySet()) {
                zip.putNextEntry(new ZipEntry(entry.getKey()));
                zip.write(entry.getValue().getBytes(StandardCharsets.UTF_8));
                zip.closeEntry();
            }
        }
        return buffer.toByteArray();
    }

    /** A two-page in-memory PDF, first page intentionally blank (port of tiny_pdf). */
    private static byte[] tinyPdf(String text) {
        byte[] stream = ("BT /F1 12 Tf 20 40 Td (" + text + ") Tj ET").getBytes(StandardCharsets.ISO_8859_1);
        byte[][] objects = {
                "<< /Type /Catalog /Pages 2 0 R >>".getBytes(StandardCharsets.ISO_8859_1),
                "<< /Type /Pages /Count 2 /Kids [3 0 R 4 0 R] /MediaBox [0 0 240 180] >>"
                        .getBytes(StandardCharsets.ISO_8859_1),
                "<< /Type /Page /Parent 2 0 R /Resources << >> >>".getBytes(StandardCharsets.ISO_8859_1),
                "<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>"
                        .getBytes(StandardCharsets.ISO_8859_1),
                "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>".getBytes(StandardCharsets.ISO_8859_1),
                null,
        };
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] prefix = "%PDF-1.4\n".getBytes(StandardCharsets.ISO_8859_1);
        out.write(prefix, 0, prefix.length);
        long[] offsets = new long[6];
        int offset = out.size();
        for (int index = 1; index <= 6; index++) {
            offsets[index - 1] = offset;
            byte[] content;
            if (index == 6) {
                content = ("<< /Length " + stream.length + " >>\nstream\n").getBytes(StandardCharsets.ISO_8859_1);
                byte[] tail = "\nendstream".getBytes(StandardCharsets.ISO_8859_1);
                byte[] full = new byte[content.length + stream.length + tail.length];
                System.arraycopy(content, 0, full, 0, content.length);
                System.arraycopy(stream, 0, full, content.length, stream.length);
                System.arraycopy(tail, 0, full, content.length + stream.length, tail.length);
                content = full;
            } else {
                content = objects[index - 1];
            }
            byte[] head = (index + " 0 obj\n").getBytes(StandardCharsets.ISO_8859_1);
            byte[] foot = "\nendobj\n".getBytes(StandardCharsets.ISO_8859_1);
            out.write(head, 0, head.length);
            out.write(content, 0, content.length);
            out.write(foot, 0, foot.length);
            offset = out.size();
        }
        StringBuilder xref = new StringBuilder("xref\n0 7\n0000000000 65535 f \n");
        for (long value : offsets) {
            xref.append(String.format("%010d 00000 n \n", value));
        }
        xref.append("trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n").append(offset).append("\n%%EOF\n");
        byte[] xrefBytes = xref.toString().getBytes(StandardCharsets.ISO_8859_1);
        out.write(xrefBytes, 0, xrefBytes.length);
        return out.toByteArray();
    }

    @Test
    void decodingAndLineLabels() {
        String text = "\n示例\n\n考点";
        for (String encoding : new String[]{"utf-8-sig", "utf-16", "gb18030"}) {
            byte[] data = switch (encoding) {
                case "utf-8-sig" -> {
                    byte[] body = text.getBytes(StandardCharsets.UTF_8);
                    byte[] out = new byte[3 + body.length];
                    out[0] = (byte) 0xef;
                    out[1] = (byte) 0xbb;
                    out[2] = (byte) 0xbf;
                    System.arraycopy(body, 0, out, 3, body.length);
                    yield out;
                }
                case "utf-16" -> text.getBytes(StandardCharsets.UTF_16);
                default -> text.getBytes(Charset.forName("GB18030"));
            };
            Map<String, Object> result = ParseService.parseMaterial("课件.MD", data);
            assertEquals(List.of(Map.of("label", "第 2–4 行", "text", "示例\n考点")), pages(result), encoding);
            assertEquals(List.of(), warnings(result));
        }
    }

    @Test
    void wordRunsAndTable() throws Exception {
        String word = "<w:document xmlns:w=\"urn:w\"><w:body><w:p><w:r><w:t>概</w:t><w:t>念</w:t></w:r></w:p>"
                + "<w:tbl><w:tr><w:tc><w:p><w:r><w:t>表格</w:t></w:r></w:p></w:tc></w:tr></w:tbl>"
                + "</w:body></w:document>";
        Map<String, Object> result = ParseService.parseMaterial("复习.docx",
                office(Map.of("word/document.xml", word)));
        assertEquals(List.of(Map.of("label", "第 1–2 段", "text", "概念\n表格")), pages(result));
    }

    @Test
    void pptxUsesPresentationOrder() throws Exception {
        Map<String, String> files = Map.of(
                "ppt/presentation.xml", "<p:presentation xmlns:p=\"urn:p\" xmlns:r=\"urn:r\"><p:sldIdLst>"
                        + "<p:sldId id=\"135\" r:id=\"z\"/><p:sldId id=\"128\" r:id=\"a\"/>"
                        + "</p:sldIdLst></p:presentation>",
                "ppt/_rels/presentation.xml.rels", "<Relationships><Relationship Id=\"a\" Target=\"slides/slide1.xml\"/>"
                        + "<Relationship Id=\"z\" Target=\"/ppt/slides/slide9.xml\"/></Relationships>",
                "ppt/slides/slide1.xml", "<s><p><t>第二张</t></p></s>",
                "ppt/slides/slide9.xml", "<s><p><t>第一张</t></p></s>");
        Map<String, Object> result = ParseService.parseMaterial("例题.pptx", office(files));
        assertEquals(List.of(Map.of("label", "第 1 张幻灯片", "text", "第一张"),
                Map.of("label", "第 2 张幻灯片", "text", "第二张")), pages(result));
    }

    @Test
    void invalidMaterials() throws Exception {
        for (Object[] caseData : List.of(
                new Object[]{"a.docx", "hello".getBytes(StandardCharsets.UTF_8)},
                new Object[]{"a.docx", office(Map.of("word/document.xml", "hello"))},
                new Object[]{"a.docx", office(Map.of("word/document.xml", "<!DOCTYPE x><x/>"))},
                new Object[]{"a.pptx", office(Map.of("a", "missing"))},
                new Object[]{"a.txt", new byte[0]},
                new Object[]{"a.txt", new byte[]{0, 0}},
                new Object[]{"a.bin", "test".getBytes(StandardCharsets.UTF_8)})) {
            Problem error = assertThrows(Problem.class,
                    () -> ParseService.parseMaterial((String) caseData[0], (byte[]) caseData[1]),
                    (String) caseData[0]);
            assertTrue(error.status == 400 || error.status == 415 || error.status == 422,
                    (String) caseData[0]);
        }
        long savedUpload = ParseService.maxUpload;
        long savedChars = ParseService.maxChars;
        try {
            ParseService.maxUpload = 100;
            Problem tooBig = assertThrows(Problem.class,
                    () -> ParseService.parseMaterial("a.md", new byte[101]));
            assertEquals(413, tooBig.status);
            ParseService.maxUpload = savedUpload;
            ParseService.maxChars = 100;
            Problem tooLong = assertThrows(Problem.class,
                    () -> ParseService.parseMaterial("a.md", "X".repeat(101).getBytes(StandardCharsets.UTF_8)));
            assertEquals(413, tooLong.status);
        } finally {
            ParseService.maxUpload = savedUpload;
            ParseService.maxChars = savedChars;
        }
    }

    @Test
    void cleanInvisibleAndBrokenCharacters() {
        TextNoise.Result result = TextNoise.clean("概\u200B念\u0007\uffFD");
        assertEquals("概念", result.text());
        assertEquals(2, result.invisible());
        assertEquals(1, result.broken());
        assertFalse(result.repairedMojibake());
    }

    @Test
    void repairsCommonMojibake() {
        TextNoise.Result result = TextNoise.clean("ä¸­æ–‡");
        assertEquals("中文", result.text());
        assertTrue(result.repairedMojibake());
        assertEquals(0, result.broken());
    }

    @Test
    void uploadNoiseIsRemovedAndReported() {
        String raw = "概\u200B念\u0007 \uFFFD\n\n\n\n考点";
        Map<String, Object> result = ParseService.parseMaterial("a.md", raw.getBytes(StandardCharsets.UTF_8));
        assertEquals(List.of(Map.of("label", "第 1–5 行", "text", "概念\n考点")), pages(result));
        List<String> warnings = warnings(result);
        assertTrue(warnings.stream().anyMatch(warning -> warning.contains("2 个不可见")), warnings.toString());
        assertTrue(warnings.stream().anyMatch(warning -> warning.contains("1 个无法识别")), warnings.toString());
    }

    @Test
    void pdfLocationsAndScans() {
        Map<String, Object> result = ParseService.parseMaterial("考卷.pdf", tinyPdf("exercise"));
        assertEquals(List.of(Map.of("label", "第 2 页", "text", "exercise")), pages(result));
        assertTrue(warnings(result).get(0).contains("第 1 页"), warnings(result).toString());
        Problem scan = assertThrows(Problem.class, () -> ParseService.parseMaterial("扫描.pdf", tinyPdf("")));
        assertEquals(422, scan.status);
        assertTrue(scan.getMessage().contains("OCR"), scan.getMessage());
    }
}
