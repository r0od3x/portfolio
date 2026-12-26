// Every word on the site lives here. Facts come from the CV, the repositories
// and the projects' own measurements; nothing is rounded up.

export const profile = {
  name: "Mohamed Reda Ghalbi",
  email: "ghalbimohamedreda@gmail.com",
  github: "https://github.com/r0od3x",
  linkedin: "https://www.linkedin.com/in/mohamed-reda-ghalbi-941b1126b/",
  resume: "/resume.pdf",
};

/** The links in the top bar. */
export const nav = [
  { act: "maintidoc", label: "Work" },
  { act: "record", label: "Experience" },
  { act: "chess", label: "Games" },
  { act: "skills", label: "Skills" },
  { act: "contact", label: "Contact" },
];

export const news = [
  { when: "Dec 2026", what: "MaintiDoc runs end to end: search, cited answer, approved ticket. Tested on 150 scenarios." },
  { when: "Autumn 2026", what: "Started the Master IA2 of Université Côte d’Azur, alongside my engineering degree." },
  { when: "Oct 2026", what: "Finished the web version of Save the Rabbits! and began rebuilding it in Godot." },
  { when: "Sep 2026", what: "Wrote minixgb, a gradient boosting library in C++." },
  { when: "Summer 2026", what: "Data science internship at Crédit du Maroc, forecasting branch cash flows." },
];

export type Project = {
  act: string;
  name: string;
  line: string;
  body: string;
  /** Only shown when the 3D floor is running. */
  live?: string;
  facts: { value: string; label: string }[];
  stack: string;
  repo?: string;
  note: string;
};

export const projects: Project[] = [
  {
    act: "maintidoc",
    name: "MaintiDoc",
    line: "An assistant for storage maintenance that shows its sources.",
    body: "The same amber light means different things on different machines. A technician asks a question, with a photo if it helps. MaintiDoc identifies the model, answers with the manual pages it used, and drafts a ticket that a second person approves.",
    facts: [
      { value: "150", label: "test scenarios" },
      { value: "97%", label: "had the right page in the top 5" },
      { value: "0", label: "documents leaked across access rights" },
    ],
    stack: "LangGraph, Qdrant, BGE-M3, MCP, FastAPI",
    repo: "https://github.com/r0od3x/maintidoc",
    note: "Measured on a fictional set of manuals written for the project.",
  },
  {
    act: "minixgb",
    name: "minixgb",
    line: "Gradient boosting, written from scratch in C++.",
    body: "I wanted to know how XGBoost works inside, so I built the core of it: a multithreaded C++ engine, an R package, and exact TreeSHAP to explain each prediction. A CUDA version is in progress.",
    live: "The surface here is a small version, fitted in your browser. Scrolling adds trees.",
    facts: [
      { value: "110×", label: "faster after switching to histograms (381.6 s to 3.4 s)" },
      { value: "24×", label: "faster TreeSHAP, by allocating less memory" },
    ],
    stack: "C++, OpenMP, R, CUDA",
    note: "100,000 rows, 30 features, 100 rounds. The code is still private.",
  },
  {
    act: "nutrivision",
    name: "NutriVision AI",
    line: "Calories and macronutrients from a single photo.",
    body: "A fine-tuned EfficientNet-B3 predicts calories, mass, protein, fat and carbohydrates directly from the image, with no food database behind it. It’s served by FastAPI and used through a Flutter app.",
    facts: [
      { value: "36.4", label: "kcal average error on Nutrition5K" },
      { value: "17%", label: "lower than Google Research’s published baseline (44.0)" },
    ],
    stack: "PyTorch, EfficientNet-B3, FastAPI, Flutter",
    repo: "https://github.com/r0od3x/NutriVision-AI",
    note: "Built by a team of two.",
  },
  {
    act: "medai",
    name: "MedAI",
    line: "AI agents that prepare a consultation, with a doctor in control.",
    body: "One agent interviews the patient, one flags what looks urgent, one writes the report. Before the report, the process stops and waits for a doctor to approve it.",
    facts: [
      { value: "4", label: "steps: intake, triage, doctor, report" },
      { value: "1", label: "approval only a doctor can give" },
    ],
    stack: "LangGraph, FastAPI, Streamlit, GPT-4o",
    repo: "https://github.com/r0od3x/projet_agentic_med_ai",
    note: "Academic project, not a medical device.",
  },
];

export type Item = { name: string; what: string; year: string; href: string; play?: boolean };
export const more: Item[] = [
  { name: "Snake.io", what: "Twelve species of snake driven by Reynolds steering behaviours. Two can play over Wi-Fi.", year: "2026", href: "https://r0od3x.github.io/SnakeioClone/", play: true },
  { name: "Darwin GP", what: "Racing drivers whose neural networks evolved over hundreds of generations.", year: "2026", href: "https://r0od3x.github.io/DarwinGP/", play: true },
  { name: "Gestion des arbitres", what: "Assigns referees to tournaments and notifies them over WhatsApp.", year: "2026", href: "https://github.com/r0od3x/gestion-arbitres" },
  { name: "MIAGED", what: "Second-hand clothing app that recognises the garment on the device.", year: "2026", href: "https://github.com/r0od3x/miaged-flutter" },
  { name: "Snake, self-taught", what: "Deep Q-learning. It averages about 30 points a game.", year: "2026", href: "https://github.com/r0od3x/snake-ai-dqn" },
  { name: "Customs certificates", what: "Turns a folder of PDFs into completed customs paperwork. Built for GPC.", year: "2025", href: "https://github.com/r0od3x/gestionfacture" },
  { name: "SugarSight", what: "Diabetes risk from eight measurements, with about 81% test accuracy.", year: "2025", href: "https://github.com/r0od3x/SugarSight" },
  { name: "Casa Dojo", what: "Members and payments for a sports club.", year: "2025", href: "https://github.com/r0od3x/casadojo" },
  { name: "Iaido scoreboard", what: "Tournament scoring, run from the keyboard.", year: "2025", href: "https://github.com/r0od3x/iaido-scoreboard" },
];

export const cards = [
  { id: "bomb", name: "Bomb", text: "One enemy piece won’t see this coming.", cost: 9 },
  { id: "beam_me_up", name: "Beam Me Up", text: "A small craft collects one of your own pieces. It isn’t captured.", cost: 9 },
  { id: "falling_hazard", name: "Falling Hazard", text: "One empty square is not as solid as it looks.", cost: 14 },
  { id: "identity_crisis", name: "Identity Crisis", text: "One of your pieces forgets what it is.", cost: 9 },
  { id: "final_verdict", name: "Guilty", text: "One enemy piece stands accused.", cost: 14 },
];

/** One step each on the floor; `year` is what gets written on it. */
export const record = [
  { year: "22", when: "2022 to 2027", title: "EMSI Casablanca", where: "Engineering degree, AI and data science", what: "Five years of computer science, the last ones in artificial intelligence and data. Class delegate, and one of the organisers of the school’s 11th careers forum." },
  { year: "24", when: "Summer 2024", title: "FedEx", where: "Data and analytics intern", what: "Built an attendance analytics system with Flask and PostgreSQL, and automated the HR indicators reported from it." },
  { year: "25", when: "Summer 2025", title: "GPC", where: "Data and AI automation intern", what: "Built pipelines that read PDFs, scans, Excel and XML into one PostgreSQL database, and a desktop app that fills in customs certificates." },
  { year: "26", when: "Summer 2026", title: "Crédit du Maroc", where: "Data science and AI intern", what: "Forecast cash inflows and outflows for each branch, and built a Power BI dashboard to follow the budget." },
  { year: "27", when: "2026 to 2027", title: "Université Côte d’Azur", where: "Master IA2, double degree with EMSI", what: "Reactive AI, conversational agents, machine learning on GPUs and mobile AI. Both degrees finish in 2027." },
];

export const skills = [
  { title: "Models", items: "PyTorch, scikit-learn, EfficientNet, ResNet, gradient boosting, time series, Q-learning, genetic algorithms" },
  { title: "Agents", items: "LangGraph, LangChain, RAG, Qdrant, ChromaDB, MCP, Claude and OpenAI APIs" },
  { title: "Data", items: "SQL, PostgreSQL, MongoDB, Power BI, ETL, Tesseract OCR, Pandas" },
  { title: "Code", items: "Python, C++, CUDA, R, TypeScript, GDScript, Dart" },
  { title: "Shipping", items: "FastAPI, React, Flutter, Docker, MLflow, Three.js, Godot" },
];
export const certificates = [
  { title: "Deep Learning Specialization, 5 courses", by: "DeepLearning.AI, 2026" },
  { title: "CS50x", by: "HarvardX, 2024" },
  { title: "Agile Project Management", by: "Google" },
  { title: "AWS Certified AI Practitioner", by: "In preparation" },
];
export const life = "I speak Arabic, French and English, and some German. Outside work I compete in judo: second at the 2024 Coupe du Trône.";
