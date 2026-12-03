"""Optional PDF export: python -m pip install reportlab; python scripts/render-report.py."""
from pathlib import Path
from xml.sax.saxutils import escape
import re
import textwrap
from reportlab.pdfgen import canvas
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Preformatted, Table, TableStyle, PageBreak
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'output/pdf/LAB6_Payments_Rahil_Msouhli.pdf'
DEST.parent.mkdir(parents=True, exist_ok=True)
styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name='BodyReport', fontName='Helvetica', fontSize=9.5, leading=13,
    textColor=colors.HexColor('#223047'), spaceAfter=6, allowWidows=0, allowOrphans=0))
styles.add(ParagraphStyle(name='TitleReport', fontName='Helvetica-Bold', fontSize=23, leading=28,
    textColor=colors.HexColor('#143b59'), spaceAfter=18))
styles.add(ParagraphStyle(name='PartReport', fontName='Helvetica-Bold', fontSize=16, leading=21,
    textColor=colors.HexColor('#143b59'), spaceBefore=10, spaceAfter=12, keepWithNext=True))
styles.add(ParagraphStyle(name='QuestionReport', fontName='Helvetica-Bold', fontSize=12, leading=16,
    textColor=colors.HexColor('#176c7b'), spaceBefore=12, spaceAfter=8, keepWithNext=True))
styles.add(ParagraphStyle(name='CodeReport', fontName='Courier', fontSize=7.4, leading=10,
    leftIndent=8, rightIndent=8, borderPadding=8, backColor=colors.HexColor('#edf2f6'), spaceBefore=4, spaceAfter=10))
styles.add(ParagraphStyle(name='TableReport', parent=styles['BodyReport'], fontSize=8.5, leading=11, spaceAfter=0))

def inline(value):
    value = value.replace('\u2011', '-').replace('\u2013', '-').replace('\u2014', '-')
    value = value.replace('→', '-&gt;')
    value = escape(value).replace('-&amp;gt;', '-&gt;')
    value = re.sub(r'\[([^\]]+)\]\((https?://[^)]+)\)', r'<link href="\2" color="#176c7b">\1</link>', value)
    value = re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', value)
    value = re.sub(r'`([^`]+)`', r'<font name="Courier" size="8.5">\1</font>', value)
    return value.replace('@@LINEBREAK@@', '<br/>')

story = []
lines = (ROOT / 'docs/LAB6_Rapport_Payments.md').read_text(encoding='utf-8').splitlines()
i = 0
while i < len(lines):
    line = lines[i]
    if not line.strip(): i += 1; continue
    if line.startswith('```'):
        block = []; i += 1
        while i < len(lines) and not lines[i].startswith('```'):
            block.extend(textwrap.wrap(lines[i], width=102, subsequent_indent='  ', replace_whitespace=False, drop_whitespace=False) or [''])
            i += 1
        story.append(Preformatted('\n'.join(block), styles['CodeReport'])); i += 1; continue
    if line.startswith('|'):
        rows = []
        while i < len(lines) and lines[i].startswith('|'):
            cells = [c.strip() for c in lines[i].strip('|').split('|')]
            if not all(re.fullmatch(r':?-+:?', c) for c in cells):
                rows.append([Paragraph(inline(c), styles['TableReport']) for c in cells])
            i += 1
        widths = [89*mm, 81*mm] if len(rows[0]) == 2 else [170*mm/len(rows[0])]*len(rows[0])
        table = Table(rows, colWidths=widths, repeatRows=1, hAlign='LEFT')
        table.setStyle(TableStyle([
            ('BACKGROUND', (0,0), (-1,0), colors.HexColor('#dbeaf0')),
            ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, colors.HexColor('#f4f7fa')]),
            ('VALIGN', (0,0), (-1,-1), 'TOP'), ('LEFTPADDING', (0,0), (-1,-1), 7),
            ('RIGHTPADDING', (0,0), (-1,-1), 7), ('TOPPADDING', (0,0), (-1,-1), 7),
            ('BOTTOMPADDING', (0,0), (-1,-1), 7), ('LINEBELOW', (0,0), (-1,0), .6, colors.HexColor('#93b3c2')),
        ]))
        story.extend([table, Spacer(1, 9)]); continue
    if line.startswith('# '): story.append(Paragraph(inline(line[2:]), styles['TitleReport'])); i += 1; continue
    if line.startswith('## '):
        if 'PART II ' in line or 'PART III ' in line: story.append(PageBreak())
        story.append(Paragraph(inline(line[3:]), styles['PartReport'])); i += 1; continue
    if line.startswith('### '): story.append(Paragraph(inline(line[4:]), styles['QuestionReport'])); i += 1; continue
    paragraph = [line]; i += 1
    while i < len(lines) and lines[i].strip() and not lines[i].startswith(('#', '```', '|', '- ')):
        paragraph.append(lines[i]); i += 1
    value = ' '.join(p.rstrip() + ('@@LINEBREAK@@' if p.endswith('  ') else '') for p in paragraph)
    if value.startswith('- '): value = value[2:]
    story.append(Paragraph(inline(value), styles['BodyReport']))

class NumberedCanvas(canvas.Canvas):
    def __init__(self, *args, **kwargs): super().__init__(*args, **kwargs); self.saved = []
    def showPage(self): self.saved.append(dict(self.__dict__)); self._startPage()
    def save(self):
        count = len(self.saved)
        for state in self.saved:
            self.__dict__.update(state)
            self.setStrokeColor(colors.HexColor('#bfd0dc')); self.line(20*mm, 17*mm, 190*mm, 17*mm)
            self.setFont('Helvetica', 8); self.setFillColor(colors.HexColor('#5b6b7c'))
            self.drawString(20*mm, 12*mm, 'MSOA - LAB6 | Payments | Rahil Msouhli')
            self.drawRightString(190*mm, 12*mm, f'{self._pageNumber} / {count}')
            canvas.Canvas.showPage(self)
        canvas.Canvas.save(self)

doc = SimpleDocTemplate(str(DEST), pagesize=A4, leftMargin=20*mm, rightMargin=20*mm,
    topMargin=20*mm, bottomMargin=24*mm, title='LAB6 - Payments - Rahil Msouhli', author='Rahil Msouhli')
doc.build(story, canvasmaker=NumberedCanvas)
print(DEST)
