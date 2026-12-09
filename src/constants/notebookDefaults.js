export const MAX_PAGES = 250;

export const THEME_COLORS = {
  primary: '#F8C8DC',
  secondary: '#F4B6CE',
  softRose: '#EFA3C4',
  background: '#FFF5F9',
  paper: '#FFFCFD',
  text: '#594450',
  accent: '#D979A5',
};

export const FONT_FAMILIES = [
  { label: 'Poppins', value: '"Poppins", sans-serif' },
  { label: 'Inter', value: '"Inter", sans-serif' },
  { label: 'Nunito', value: '"Nunito", sans-serif' },
  { label: 'Lato', value: '"Lato", sans-serif' },
  { label: 'Roboto', value: '"Roboto", sans-serif' },
  { label: 'Open Sans', value: '"Open Sans", sans-serif' },
  { label: 'Montserrat', value: '"Montserrat", sans-serif' },
  { label: 'Merriweather', value: '"Merriweather", serif' },
  { label: 'Playfair Display', value: '"Playfair Display", serif' },
  { label: 'Georgia', value: 'Georgia, serif' },
  { label: 'Times New Roman', value: '"Times New Roman", Times, serif' },
  { label: 'Arial', value: 'Arial, Helvetica, sans-serif' },
];

export const FONT_SIZES = [
  '11px',
  '12px',
  '13px',
  '14px',
  '15px',
  '16px',
  '18px',
  '20px',
  '22px',
  '24px',
  '28px',
  '32px',
  '36px',
];

export const LINE_SPACINGS = [
  { label: 'Compact (1.25)', value: '1.25' },
  { label: 'Normal (1.5)', value: '1.5' },
  { label: 'Relaxed (1.75)', value: '1.75' },
  { label: 'Wide (2.0)', value: '2.0' },
  { label: 'Extra (2.35)', value: '2.35' },
];

export const TEXT_COLOR_PRESETS = [
  '#594450', // Notebook Ink
  '#3A2833', // Deep Plum
  '#D979A5', // Rose Accent
  '#B84B7D', // Berry
  '#7C5295', // Study Violet
  '#3B6E8C', // Sapphire Ink
  '#2E7D67', // Sage Teal
  '#B85D3B', // Terracotta
  '#7D6B75', // Muted Mauve
];

export const HIGHLIGHT_COLOR_PRESETS = [
  { label: 'None', value: '' },
  { label: 'Baby Pink', value: '#FCE0EC' },
  { label: 'Rose Glow', value: '#F9C6DC' },
  { label: 'Buttercream', value: '#FFF3BF' },
  { label: 'Mint Leaf', value: '#D8F5E5' },
  { label: 'Sky Mist', value: '#DCEEFB' },
  { label: 'Lavender', value: '#EDE2FA' },
  { label: 'Peach', value: '#FFE3D3' },
];

export const DRAW_COLOR_PRESETS = [
  '#D979A5',
  '#594450',
  '#B84B7D',
  '#EFA3C4',
  '#7C5295',
  '#3B6E8C',
  '#2E7D67',
  '#E07A5F',
  '#F2B705',
  '#FFFFFF',
];

export const CODE_LANGUAGES = [
  { label: 'Python', value: 'python' },
  { label: 'Java', value: 'java' },
  { label: 'JavaScript', value: 'javascript' },
  { label: 'C', value: 'c' },
  { label: 'C++', value: 'cpp' },
  { label: 'HTML', value: 'xml' },
  { label: 'CSS', value: 'css' },
  { label: 'SQL', value: 'sql' },
];

export const PAPER_STYLES = [
  { id: 'ruled', label: 'Ruled' },
  { id: 'plain', label: 'Plain' },
  { id: 'dotted', label: 'Dotted' },
  { id: 'grid', label: 'Grid' },
];

export const PAPER_COLOR_PRESETS = [
  { label: 'Porcelain Pink', value: '#FFFCFD' },
  { label: 'Soft Blush', value: '#FFF7FA' },
  { label: 'Warm Cream', value: '#FFFDF7' },
  { label: 'Lavender Mist', value: '#FCF8FF' },
  { label: 'Rose Petal', value: '#FFF2F7' },
];

export const LINE_COLOR_PRESETS = [
  { label: 'Rose Hairline', value: '#F4D4E2' },
  { label: 'Blush Pink', value: '#EBC0D4' },
  { label: 'Soft Mauve', value: '#DFD2DC' },
  { label: 'Study Blue', value: '#D7E3EE' },
];

export const PAPER_LINE_SPACINGS = [
  { label: 'Tight (24px)', value: 24 },
  { label: 'Standard (28px)', value: 28 },
  { label: 'Spacious (32px)', value: 32 },
  { label: 'Wide (36px)', value: 36 },
];

export const PAGE_MARGINS = [
  { label: 'Compact', value: 'compact', paddingX: 36, paddingY: 32 },
  { label: 'Normal', value: 'normal', paddingX: 52, paddingY: 40 },
  { label: 'Wide', value: 'wide', paddingX: 72, paddingY: 50 },
];

export const DEFAULT_PAGE_STYLE = {
  paperStyle: 'ruled',
  paperColor: '#FFFCFD',
  lineColor: '#F4D4E2',
  lineSpacing: 28,
  marginSize: 'normal',
};

export const DEFAULT_NOTEBOOK_SETTINGS = {
  defaultPageStyle: { ...DEFAULT_PAGE_STYLE },
  defaultFontFamily: '"Poppins", sans-serif',
  defaultFontSize: '15px',
  showPageNumbers: true,
  animatePageFlip: true,
};

export function createPageId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `page_${crypto.randomUUID()}`;
  }
  return `page_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function createDefaultPage(styleOverrides = {}, type = 'note') {
  return {
    id: createPageId(),
    type,
    contentHtml: type === 'note' ? '<p></p>' : '',
    contentJson: null,
    plainText: '',
    headings: [],
    drawingJson: null,
    style: {
      ...DEFAULT_PAGE_STYLE,
      ...styleOverrides,
    },
    updatedAt: Date.now(),
  };
}

export function createStarterNotebookData() {
  const tocPage = {
    id: 'page_toc_1',
    type: 'toc',
    contentHtml: '',
    contentJson: null,
    plainText: 'Table of Contents',
    headings: [{ level: 1, text: 'Table of Contents' }],
    drawingJson: null,
    style: {
      paperStyle: 'ruled',
      paperColor: '#FFFCFD',
      lineColor: '#F4D4E2',
      lineSpacing: 28,
      marginSize: 'normal',
    },
    updatedAt: Date.now(),
  };

  const sampleNoteHtml = `
    <h1>1. Arrays &amp; Time Complexity</h1>
    <p>Welcome to <strong>PinkPages</strong> — your personal digital study notebook. Click anywhere to write, paste formatted notes from LeetCode or docs, switch fonts in the left stationery bar, or toggle <em>Draw &amp; Shapes</em> to sketch diagrams.</p>
    <h2>Key Patterns to Remember</h2>
    <ul>
      <li><strong>Prefix Sums:</strong> Precompute cumulative totals for <mark data-color="#FCE0EC" style="background-color: #FCE0EC">O(1) range queries</mark>.</li>
      <li><strong>Two Pointers:</strong> Ideal for sorted arrays, palindromes, and pair-sum problems.</li>
      <li><strong>Sliding Window:</strong> Maintain dynamic subarray invariants in <span style="color: #D979A5"><strong>O(n)</strong></span> time.</li>
    </ul>
    <pre><code class="language-python">def two_sum(nums, target):
    seen = {}
    for i, num in enumerate(nums):
        complement = target - num
        if complement in seen:
            return [seen[complement], i]
        seen[num] = i
    return []</code></pre>
  `.trim();

  const notePage1 = {
    id: createPageId(),
    type: 'note',
    contentHtml: sampleNoteHtml,
    contentJson: null,
    plainText:
      '1. Arrays & Time Complexity Welcome to PinkPages — your personal digital study notebook. Key Patterns to Remember Prefix Sums Two Pointers Sliding Window def two_sum(nums, target):',
    headings: [
      { level: 1, text: '1. Arrays & Time Complexity' },
      { level: 2, text: 'Key Patterns to Remember' },
    ],
    drawingJson: null,
    style: { ...DEFAULT_PAGE_STYLE },
    updatedAt: Date.now(),
  };

  const notePage2 = createDefaultPage({ paperStyle: 'dotted' }, 'note');
  const notePage3 = createDefaultPage({ paperStyle: 'grid' }, 'note');

  const pages = [tocPage, notePage1, notePage2, notePage3];

  const toc = {
    id: 'default',
    items: [
      {
        id: 'toc_1',
        title: 'Arrays & Time Complexity',
        startPage: 2,
        endPage: 2,
        children: [
          { id: 'toc_1_1', title: 'Prefix Sums & Two Sum', startPage: 2, endPage: 2 },
        ],
      },
      {
        id: 'toc_2',
        title: 'Dotted Scratchpad',
        startPage: 3,
        endPage: 3,
        children: [],
      },
      {
        id: 'toc_3',
        title: 'Architecture & Grid Notes',
        startPage: 4,
        endPage: 4,
        children: [],
      },
    ],
    updatedAt: Date.now(),
  };

  const notebook = {
    id: 'default',
    title: 'Computer Science & DSA Study Notebook',
    pageOrder: pages.map((p) => p.id),
    settings: { ...DEFAULT_NOTEBOOK_SETTINGS },
    schemaVersion: 1,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  return { notebook, pages, toc };
}
