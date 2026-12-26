package com.zhiyu.parse;

import com.zhiyu.Problem;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NamedNodeMap;
import org.w3c.dom.Node;
import org.xml.sax.SAXException;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CharsetDecoder;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipException;
import java.util.zip.ZipFile;

/**
 * Port of server.py's parse_material pipeline. Like python, Office documents are
 * read with plain zip + DOM (no POI), keeping paragraph traversal, slide ordering,
 * XML guards, limits and Chinese error texts byte-identical.
 */
public final class ParseService {

    public static final long MIB = 1024 * 1024;
    public static long maxUpload = 30 * MIB;   // patched by tests, mirrors python MAX_UPLOAD
    public static long maxChars = 1_000_000;   // mirrors python MAX_CHARS
    public static int maxPages = 2_000;        // mirrors python MAX_PAGES

    private ParseService() {
    }

    public record Page(String label, String text) {
    }

    public static Map<String, Object> parseMaterial(String name, byte[] data) {
        if (data.length == 0) {
            throw new Problem("文件内容为空。");
        }
        if (data.length > maxUpload) {
            throw new Problem("单个文件不能超过 30 MiB。", 413);
        }
        String lower = name.toLowerCase();
        int dot = lower.lastIndexOf('.');
        String ext = dot >= 0 ? lower.substring(dot) : "";
        try {
            switch (ext) {
                case ".txt", ".md" -> {
                    return parsePlain(data);
                }
                case ".docx", ".pptx" -> {
                    return parseOffice(ext, data);
                }
                case ".pdf" -> {
                    return parsePdf(data);
                }
                default -> {
                    throw new Problem("支持 PDF、DOCX、PPTX、TXT 和 MD，请转换格式后导入。", 415);
                }
            }
        } catch (Problem problem) {
            throw problem;
        } catch (CharacterCodingException e) {
            throw new Problem("无法识别字符编码，请另存为 UTF-8 文本或标准 Office 文件。", 422);
        } catch (IOException | RuntimeException e) {
            throw new Problem("无法解析文档，请检查格式、加密状态和文件完整性。", 422);
        }
    }

    // ------------------------------------------------------------- plain text

    private static Map<String, Object> parsePlain(byte[] data) throws CharacterCodingException {
        String text;
        boolean utf16Bom = data.length >= 2
                && ((data[0] == (byte) 0xff && data[1] == (byte) 0xfe)
                || (data[0] == (byte) 0xfe && data[1] == (byte) 0xff));
        if (utf16Bom) {
            text = new String(data, StandardCharsets.UTF_16);
        } else {
            try {
                text = strictDecode(data, "UTF-8");
                if (text.startsWith("\uFEFF")) {
                    text = text.substring(1);
                }
            } catch (CharacterCodingException e) {
                text = strictDecode(data, "GB18030");
            }
        }
        if (text.indexOf('\u0000') >= 0) {
            throw new Problem("文件不像纯文本，请另存为 UTF-8 编码。");
        }
        if (text.length() > maxChars) {
            throw new Problem("文本超过 100 万字，请分章节导入。", 413);
        }
        return collectPages(groupLines(splitLines(text), "行"));
    }

    private static String strictDecode(byte[] data, String charset) throws CharacterCodingException {
        CharsetDecoder decoder = Charset.forName(charset).newDecoder()
                .onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT);
        return decoder.decode(ByteBuffer.wrap(data)).toString();
    }

    /** Python str.splitlines boundaries: \r\n, \r, \n, \v, \f, 0x1c-0x1e, 0x85, 2028, 2029. */
    static List<String> splitLines(String text) {
        List<String> out = new ArrayList<>();
        int start = 0;
        int i = 0;
        while (i < text.length()) {
            char c = text.charAt(i);
            int next;
            if (c == '\r') {
                next = (i + 1 < text.length() && text.charAt(i + 1) == '\n') ? i + 2 : i + 1;
            } else if (c == '\n' || c == '\u000B' || c == '\u000C' || c == '\u001C'
                    || c == '\u001D' || c == '\u001E' || c == '\u0085'
                    || c == '\u2028' || c == '\u2029') {
                next = i + 1;
            } else {
                i++;
                continue;
            }
            out.add(text.substring(start, i));
            start = next;
            i = next;
        }
        if (start < text.length()) {
            out.add(text.substring(start));
        }
        return out;
    }

    /** Port of group_lines(): batch non-blank lines under 2400 chars, keep numbering. */
    static List<Page> groupLines(List<String> lines, String unit) {
        List<Page> out = new ArrayList<>();
        List<String> batch = new ArrayList<>();
        int size = 0;
        int start = 0;
        int end = 0;
        for (int index = 1; index <= lines.size(); index++) {
            String line = lines.get(index - 1);
            if (line.isBlank()) {
                continue;
            }
            if (!batch.isEmpty() && size + line.length() > 2400) {
                out.add(current(start, end, batch, unit));
                batch = new ArrayList<>();
                size = 0;
            }
            if (batch.isEmpty()) {
                start = index;
            }
            batch.add(line);
            size += line.length() + 1;
            end = index;
        }
        if (!batch.isEmpty()) {
            out.add(current(start, end, batch, unit));
        }
        return out;
    }

    private static Page current(int start, int end, List<String> batch, String unit) {
        String location = start == end ? String.valueOf(start) : start + "–" + end;
        return new Page("第 " + location + " " + unit, String.join("\n", batch));
    }

    // ------------------------------------------------------- shared collection

    /** Port of collect_pages(): blank pages are skipped but keep their label for the warning. */
    static Map<String, Object> collectPages(List<Page> entries) {
        List<Map<String, Object>> pages = new ArrayList<>();
        List<String> missing = new ArrayList<>();
        long total = 0;
        int invisible = 0;
        int broken = 0;
        int repaired = 0;
        for (Page entry : entries) {
            if (pages.size() + missing.size() >= maxPages) {
                throw new Problem("材料超过 2000 页，请拆分后导入。", 413);
            }
            TextNoise.Result cleaned = TextNoise.clean(entry.text());
            String text = cleaned.text();
            invisible += cleaned.invisible();
            broken += cleaned.broken();
            if (cleaned.repairedMojibake()) {
                repaired++;
            }
            if (text.isEmpty()) {
                missing.add(entry.label());
                continue;
            }
            total += text.length();
            if (total > maxChars) {
                throw new Problem("提取的文字超过 100 万字，请分章节导入。", 413);
            }
            Map<String, Object> page = new LinkedHashMap<>();
            page.put("label", entry.label());
            page.put("text", text);
            pages.add(page);
        }
        if (pages.isEmpty()) {
            throw new Problem("没有提取到文字。扫描件或图片需先做 OCR 文字识别，再导入可选中文字的文件。", 422);
        }
        List<String> warnings = new ArrayList<>();
        if (!missing.isEmpty()) {
            List<String> first = missing.subList(0, Math.min(6, missing.size()));
            String places = String.join("、", first) + (missing.size() > 6 ? "等" : "");
            warnings.add(places + "未提取到文字，已跳过。图片或扫描页请先做 OCR。");
        }
        if (repaired > 0) {
            warnings.add("检测到疑似编码乱码，已自动修复 " + repaired + " 页。");
        }
        if (invisible > 0) {
            warnings.add("已清理 " + invisible + " 个不可见字符（如零宽字符、控制符）。");
        }
        if (broken > 0) {
            warnings.add("已移除 " + broken + " 个无法识别的乱码字符，建议核对原文件。");
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("pages", pages);
        out.put("warnings", warnings);
        return out;
    }

    // ----------------------------------------------------------------- office

    private static Map<String, Object> parseOffice(String ext, byte[] data) throws IOException {
        Path temp = Files.createTempFile("zhiyu-office", ".zip");
        try {
            Files.write(temp, data);
            try (ZipFile zip = new ZipFile(temp.toFile(), StandardCharsets.UTF_8)) {
                List<ZipEntry> files = new ArrayList<>();
                var enumeration = zip.entries();
                while (enumeration.hasMoreElements()) {
                    files.add(enumeration.nextElement());
                }
                long sum = 0;
                for (ZipEntry entry : files) {
                    sum += Math.max(entry.getSize(), 0);
                }
                if (files.size() > 5000 || sum > 180 * MIB) {
                    throw new Problem("Office 文档解压后过大，请按章节拆分。", 413);
                }
                for (ZipEntry entry : files) {
                    int method = entry.getMethod();
                    if (method != ZipEntry.STORED && method != ZipEntry.DEFLATED) {
                        throw new Problem("文档的压缩格式无法读取，请另存为标准 Office 文件。", 422);
                    }
                }
                if (ext.equals(".docx")) {
                    Element document = readXml(zip, "word/document.xml");
                    return collectPages(groupLines(paragraphs(document), "段"));
                }
                return collectPages(slidePages(zip));
            } catch (IOException | SAXException e) {
                throw new Problem("无法解析文档，请检查格式、加密状态和文件完整性。", 422);
            }
        } finally {
            Files.deleteIfExists(temp);
        }
    }

    /**
     * Port of read_xml(): size guard then read; encrypted members fail at read time
     * (java.util.zip throws ZipException("encrypted")), mapped to the python message.
     */
    static Element readXml(ZipFile zip, String name) throws IOException, SAXException {
        ZipEntry entry = zip.getEntry(name);
        if (entry == null) {
            throw new IOException("missing part " + name);
        }
        if (entry.getSize() > 16 * MIB) {
            throw new Problem("文档中的 XML 文件过大或已加密，请分拆或解除加密。", 422);
        }
        byte[] raw;
        try (InputStream in = zip.getInputStream(entry)) {
            raw = in.readAllBytes();
        } catch (ZipException e) {
            if (e.getMessage() != null && e.getMessage().toLowerCase().contains("encrypted")) {
                throw new Problem("文档中的 XML 文件过大或已加密，请分拆或解除加密。", 422);
            }
            throw e;
        }
        String xml;
        if (raw.length >= 2 && ((raw[0] == (byte) 0xff && raw[1] == (byte) 0xfe)
                || (raw[0] == (byte) 0xfe && raw[1] == (byte) 0xff))) {
            xml = new String(raw, StandardCharsets.UTF_16);
        } else {
            xml = new String(raw, StandardCharsets.UTF_8);
            if (xml.startsWith("\uFEFF")) {
                xml = xml.substring(1);
            }
        }
        if (xml.indexOf('\u0000') >= 0 || xml.contains("<!DOCTYPE") || xml.contains("<!ENTITY")) {
            throw new Problem("文档含不支持的 XML 声明，请另存为标准 Office 文件。", 422);
        }
        return documentElement(xml);
    }

    static Element documentElement(String xml) {
        try {
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setNamespaceAware(true);
            factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
            factory.setExpandEntityReferences(false);
            DocumentBuilder builder = factory.newDocumentBuilder();
            // Without this the JAXP default prints "[Fatal Error]" to stderr before
            // throwing; corrupt office files are user input, not a console event.
            builder.setErrorHandler(new org.xml.sax.ErrorHandler() {
                @Override
                public void warning(org.xml.sax.SAXParseException e) {
                }

                @Override
                public void error(org.xml.sax.SAXParseException e) throws org.xml.sax.SAXException {
                    throw e;
                }

                @Override
                public void fatalError(org.xml.sax.SAXParseException e) throws org.xml.sax.SAXException {
                    throw e;
                }
            });
            Document document = builder.parse(new ByteArrayInputStream(xml.getBytes(StandardCharsets.UTF_8)));
            return document.getDocumentElement();
        } catch (Exception e) {
            throw new Problem("无法解析文档，请检查格式、加密状态和文件完整性。", 422);
        }
    }

    /** Port of paragraphs(): outermost w:p only; nested text-box content folds in once. */
    static List<String> paragraphs(Element root) {
        List<String> out = new ArrayList<>();
        collectParagraphs(root, out);
        return out;
    }

    private static void collectParagraphs(Node node, List<String> out) {
        for (int i = 0; i < node.getChildNodes().getLength(); i++) {
            Node child = node.getChildNodes().item(i);
            if (child.getNodeType() != Node.ELEMENT_NODE) {
                continue;
            }
            if ("p".equals(local(child))) {
                out.add(paragraphText(child));
            } else {
                collectParagraphs(child, out);
            }
        }
    }

    private static String paragraphText(Node block) {
        StringBuilder parts = new StringBuilder();
        List<Node> nodes = new ArrayList<>();
        nodes.add(block);
        int index = 0;
        while (index < nodes.size()) {
            Node node = nodes.get(index++);
            String tag = local(node);
            if ("t".equals(tag)) {
                parts.append(node.getTextContent() == null ? "" : node.getTextContent());
            } else if ("tab".equals(tag)) {
                parts.append('\t');
            } else if ("br".equals(tag) || "cr".equals(tag)) {
                parts.append('\n');
            }
            for (int i = 0; i < node.getChildNodes().getLength(); i++) {
                Node child = node.getChildNodes().item(i);
                if (child.getNodeType() == Node.ELEMENT_NODE) {
                    nodes.add(child);
                }
            }
        }
        return parts.toString();
    }

    private static String local(Node node) {
        String name = node.getLocalName();
        if (name != null) {
            return name;
        }
        String tag = node.getNodeName();
        int colon = tag.indexOf(':');
        return colon >= 0 ? tag.substring(colon + 1) : tag;
    }

    /** Port of slide_pages(): visible order from presentation.xml, not file numbering. */
    private static List<Page> slidePages(ZipFile zip) throws IOException, SAXException {
        Element presentation = readXml(zip, "ppt/presentation.xml");
        Element rels = readXml(zip, "ppt/_rels/presentation.xml.rels");
        Map<String, String> targets = new LinkedHashMap<>();
        for (Node rel : childrenByLocal(rels, "Relationship")) {
            Element element = (Element) rel;
            if (!"External".equals(element.getAttribute("TargetMode"))) {
                targets.put(element.getAttribute("Id"), element.getAttribute("Target"));
            }
        }
        List<Page> out = new ArrayList<>();
        LinkedHashSet<String> seen = new LinkedHashSet<>();
        Element list = firstChildByLocal(presentation, "sldIdLst");
        int number = 0;
        if (list != null) {
            for (Node slide : childrenByLocal(list, "sldId")) {
                number++;
                Element element = (Element) slide;
                String rel = null;
                NamedNodeMap attributes = element.getAttributes();
                for (int i = 0; i < attributes.getLength(); i++) {
                    Node attribute = attributes.item(i);
                    String name = attribute.getNodeName();
                    if (name.endsWith(":id")) {
                        rel = attribute.getNodeValue();
                        break;
                    }
                }
                String target = rel == null ? null : targets.get(rel);
                if (target == null) {
                    throw new IOException("missing slide relationship");
                }
                String joined = target.startsWith("/") ? target : "ppt/" + target;
                String path = posixNormpath(joined);
                while (path.startsWith("/")) {
                    path = path.substring(1);
                }
                if (!path.startsWith("ppt/slides/") || !path.endsWith(".xml") || seen.contains(path)) {
                    throw new Problem("幻灯片目录异常，请重新另存为 PPTX。", 422);
                }
                seen.add(path);
                out.add(new Page("第 " + number + " 张幻灯片",
                        String.join("\n", paragraphs(readXml(zip, path)))));
            }
        }
        return out;
    }

    static List<Node> childrenByLocal(Node parent, String localName) {
        List<Node> out = new ArrayList<>();
        for (int i = 0; i < parent.getChildNodes().getLength(); i++) {
            Node child = parent.getChildNodes().item(i);
            if (child.getNodeType() == Node.ELEMENT_NODE && localName.equals(local(child))) {
                out.add(child);
            }
        }
        return out;
    }

    static Element firstChildByLocal(Node parent, String localName) {
        List<Node> found = childrenByLocal(parent, localName);
        return found.isEmpty() ? null : (Element) found.get(0);
    }

    /** Port of posixpath.normpath for forward-slash paths. */
    static String posixNormpath(String path) {
        boolean absolute = path.startsWith("/");
        List<String> parts = new ArrayList<>();
        for (String part : path.split("/")) {
            if (part.isEmpty() || part.equals(".")) {
                continue;
            }
            if (part.equals("..")) {
                if (!parts.isEmpty() && !parts.get(parts.size() - 1).equals("..")) {
                    parts.remove(parts.size() - 1);
                } else if (!absolute) {
                    parts.add("..");
                }
            } else {
                parts.add(part);
            }
        }
        return (absolute ? "/" : "") + String.join("/", parts);
    }

    // -------------------------------------------------------------------- pdf

    static Map<String, Object> parsePdf(byte[] data) {
        String head = new String(data, 0, (int) Math.min(data.length, 1024), StandardCharsets.ISO_8859_1);
        if (!head.contains("%PDF-")) {
            throw new Problem("未找到 PDF 文件头，请检查文件格式。", 422);
        }
        List<Page> pages = new ArrayList<>();
        try (PDDocument document = Loader.loadPDF(data)) {
            if (document.isEncrypted()) {
                throw new Problem("此 PDF 已加密，请提供可直接打开的版本。", 422);
            }
            int count = document.getNumberOfPages();
            for (int number = 1; number <= count; number++) {
                PDFTextStripper stripper = new PDFTextStripper();
                stripper.setSortByPosition(true);
                stripper.setStartPage(number);
                stripper.setEndPage(number);
                String text = stripper.getText(document);
                pages.add(new Page("第 " + number + " 页", text == null ? "" : text));
            }
        } catch (Problem problem) {
            throw problem;
        } catch (IOException e) {
            String message = e.getMessage() == null ? "" : e.getMessage().toLowerCase();
            if (message.contains("password") || message.contains("encrypt")) {
                throw new Problem("此 PDF 已加密，请提供可直接打开的版本。", 422);
            }
            throw new Problem("无法读取 PDF，请检查是否加密或损坏，或另存为文本版。", 422);
        }
        return collectPages(pages);
    }
}
