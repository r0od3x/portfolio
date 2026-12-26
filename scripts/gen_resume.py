"""Generates public/resume.pdf, the English one-page résumé linked from the site.

Run: python scripts/gen_resume.py   (requires: pip install reportlab)

Keep it in sync with src/data/content.ts when experience or projects change.
The phone number is left out on purpose: this PDF is publicly downloadable.
"""
from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.lib.enums import TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import HRFlowable, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "resume.pdf"

INK = HexColor("#141414")
GRAY = HexColor("#565656")
BLUE = HexColor("#1746C8")
LINE = HexColor("#D9D6CE")

styles = getSampleStyleSheet()
name_style = ParagraphStyle("Name", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=21, leading=25, textColor=INK, spaceAfter=2)
role_style = ParagraphStyle("Role", parent=styles["Normal"], fontName="Helvetica", fontSize=10.5, textColor=BLUE, spaceAfter=3)
meta_style = ParagraphStyle("Meta", parent=styles["Normal"], fontName="Helvetica", fontSize=8.8, textColor=GRAY)
h2_style = ParagraphStyle("H2", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=10, textColor=INK, spaceBefore=5, spaceAfter=2.5)
body_style = ParagraphStyle("Body", parent=styles["Normal"], fontName="Helvetica", fontSize=8.5, textColor=INK, leading=11, alignment=TA_LEFT)
bullet_style = ParagraphStyle("Bullet", parent=body_style, leftIndent=9, bulletIndent=0, spaceAfter=1)
small_style = ParagraphStyle("Small", parent=styles["Normal"], fontName="Helvetica", fontSize=8.6, textColor=GRAY, leading=12)
date_style = ParagraphStyle("Date", parent=small_style, alignment=TA_RIGHT)
title_style = ParagraphStyle("Title", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=9.6, textColor=INK, spaceAfter=1)

doc = SimpleDocTemplate(
    str(OUT),
    pagesize=A4,
    leftMargin=18 * mm,
    rightMargin=18 * mm,
    topMargin=9 * mm,
    bottomMargin=7 * mm,
    title="Mohamed Reda Ghalbi | Résumé",
    author="Mohamed Reda Ghalbi",
)
CONTENT_W = doc.width - 12  # frame has 6pt padding on each side

story = []


def heading(text):
    story.append(Paragraph(text, h2_style))


def entry(title, org, date, bullets=(), note=None):
    left = f"{title} &nbsp;<font color='#1746C8'>· {org}</font>" if org else title
    row = Table(
        [[Paragraph(left, title_style), Paragraph(date, date_style)]],
        colWidths=[CONTENT_W - 38 * mm, 38 * mm],
    )
    row.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("ALIGN", (1, 0), (1, 0), "RIGHT"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 0),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 1),
    ]))
    story.append(row)
    if note:
        story.append(Paragraph(note, small_style))
    for b in bullets:
        story.append(Paragraph(b, bullet_style, bulletText="•"))
    story.append(Spacer(1, 2))


story.append(Paragraph("Mohamed Reda Ghalbi", name_style))
story.append(Paragraph("AI &amp; Data Science Engineering Student", role_style))
story.append(Paragraph(
    "Casablanca, Morocco &nbsp;·&nbsp; ghalbimohamedreda@gmail.com &nbsp;·&nbsp; "
    "<link href='https://github.com/r0od3x'>github.com/r0od3x</link> &nbsp;·&nbsp; "
    "<link href='https://www.linkedin.com/in/mohamed-reda-ghalbi-941b1126b/'>linkedin.com/in/mohamed-reda-ghalbi-941b1126b</link>",
    meta_style,
))
story.append(Spacer(1, 4))
story.append(HRFlowable(width="100%", thickness=0.75, color=LINE))

heading("SUMMARY")
story.append(Paragraph(
    "Engineering student in AI &amp; Data Science at EMSI Casablanca, in a double degree with Université Côte d'Azur "
    "(Master IA2). Looking for a final-year internship (PFE) in 2027. Hands-on "
    "experience in predictive modelling, data pipelines and intelligent systems in banking and industrial "
    "settings, from data preparation and model training to the APIs and apps that use them.",
    body_style,
))

heading("EXPERIENCE")
entry(
    "Data Science &amp; AI Intern", "Crédit du Maroc", "Jul – Aug 2026",
    [
        "Built a machine learning pipeline forecasting cash inflows and outflows, from cleaning historical "
        "financial data to engineering temporal lag features.",
        "Contributed to the design of a decision-support system for budget tracking (Python, Pandas, Scikit-learn).",
    ],
)
entry(
    "Data &amp; AI Automation Intern", "GPC (Gharb Papier et Carton)", "Jul – Aug 2025",
    [
        "Automated ETL pipelines (PDF, Excel, XML, REST APIs to PostgreSQL) and a Tesseract OCR pipeline "
        "for production-data extraction; real-time analytics dashboards.",
        "Built a desktop app automating customs certificates: PDF/OCR extraction, FIFO allocation against "
        "the PostgreSQL declarations ledger, Excel/PDF generation.",
    ],
)
entry(
    "Data &amp; Analytics Intern", "FedEx", "Jul – Aug 2024",
    ["HR attendance analytics system (Flask + PostgreSQL) and automated HR KPI reporting via REST API."],
)

heading("PROJECTS")
entry(
    "MaintiDoc: Assistant for Storage Maintenance", "", "2026",
    ["LangGraph agent over Qdrant and BGE-M3 with cited answers, photo-based model identification and tickets "
     "that need a second person's approval. 150 test scenarios on a fictional corpus: right page in the top 5 "
     "for 97%, no access-rights leaks."],
)
entry(
    "minixgb: Gradient Boosting from Scratch", "", "2026",
    ["C++/OpenMP engine with an R package and exact TreeSHAP. Histogram splits cut training from 381.6 s to 3.4 s "
     "(100,000 rows, 30 features, 100 rounds); CUDA version in progress."],
)
entry(
    "Save the Rabbits!: Neuroevolution Game", "", "2026",
    ["Foxes whose neural networks evolved by genetic algorithm; TypeScript simulation, now being rebuilt in Godot."],
)
entry(
    "NutriVision AI: Food Recognition &amp; Nutrition Estimation", "", "Jan – Mar 2026",
    [
        "Multi-task deep learning pipeline (EfficientNet-B3 + regression head) predicting calories, mass and "
        "macronutrients from a single image, with no external food database.",
        "MAE of 36.4 kcal on Nutrition5K, 17.3% better than Google Research's published baseline (44.0 kcal); "
        "FastAPI backend, Flutter app, LLM-generated nutrition coaching (Claude / GPT-4).",
    ],
)
entry(
    "MedAI: Multi-Agent Medical Pre-Consultation", "", "2026",
    ["LangGraph pipeline (orchestrator, triage, doctor validation, synthesis) with FastAPI backend and Streamlit UI."],
)

heading("SKILLS")
skills = [
    ["Languages", "Python (advanced), C++, SQL, R, TypeScript/JavaScript"],
    ["ML &amp; AI", "PyTorch, Scikit-learn, EfficientNet, ResNet, multi-task regression, LangGraph, LangChain, RAG, Qdrant, MCP, LLM APIs (Claude, GPT-4)"],
    ["Data", "Pandas, NumPy, ETL pipelines, OCR (Tesseract), Matplotlib, Seaborn, PostgreSQL, MongoDB, Power BI"],
    ["Engineering", "FastAPI, Flask, REST APIs, React, Flutter, Git, Linux, Google Colab"],
]
t = Table([[Paragraph(f"<b>{k}</b>", body_style), Paragraph(v, body_style)] for k, v in skills],
          colWidths=[26 * mm, CONTENT_W - 26 * mm])
t.setStyle(TableStyle([
    ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ("LEFTPADDING", (0, 0), (-1, -1), 0),
    ("TOPPADDING", (0, 0), (-1, -1), 0.5),
    ("BOTTOMPADDING", (0, 0), (-1, -1), 0.5),
]))
story.append(t)

heading("CERTIFICATIONS")
story.append(Paragraph(
    "<b>Deep Learning Specialization</b>, DeepLearning.AI, 2026 (5 courses: Neural Networks and Deep Learning · "
    "Improving Deep Neural Networks · Structuring ML Projects · CNNs · Sequence Models)",
    body_style,
))
story.append(Paragraph("<b>CS50x</b>, HarvardX, 2024 &nbsp;·&nbsp; <b>Agile Project Management</b>, Google", body_style))

heading("EDUCATION")
entry("Master IA2 (double degree)", "Université Côte d'Azur, taught at EMSI", "2026 – 2027")
entry("Engineering Degree: Computer Science, AI &amp; Data Science", "EMSI Casablanca", "2022 – 2027")
entry("Baccalaureate in Physical Sciences", "", "2022")

heading("LANGUAGES &amp; ACTIVITIES")
story.append(Paragraph("<b>Languages:</b> Arabic (native) · French (fluent) · English (fluent) · German (beginner)", body_style))
story.append(Paragraph("<b>Judo:</b> 2nd place, Coupe du Trône (national), 2024 · Judo referee", body_style))
story.append(Paragraph("<b>Leadership:</b> Organizer, 11th EMSI Careers Forum (2025) · Class delegate, EMSI", body_style))

doc.build(story)
print(f"wrote {OUT}")
