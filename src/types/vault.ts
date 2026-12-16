export type VaultSize = 'compact' | 'standard' | 'deep';
export type TextDetail = 'summary' | 'full';
export type TopicBreadth = 'balanced' | 'niche';

export type VaultFileKind =
  | 'moc'
  | 'category-index'
  | 'subcategory-index'
  | 'article';

export interface VaultFile {
  path: string;
  name: string;
  title: string;
  kind: VaultFileKind;
  category?: string;
  subcategory?: string;
  wikiTitle?: string;
  wikiUrl?: string;
  content: string;
  byteSize: number;
  wordCount: number;
  links: string[];
  skippedExisting?: boolean;
}

export interface VaultStats {
  totalFiles: number;
  totalArticles: number;
  totalCategories: number;
  totalSubcategories: number;
  totalBytes: number;
  totalWords: number;
}

export interface VaultResult {
  topic: string;
  rootFolder: string;
  generatedAt: string;
  detail: TextDetail;
  files: VaultFile[];
  stats: VaultStats;
}

export interface GenerationProgressEvent {
  type: 'progress' | 'complete' | 'error';
  phase?: string;
  message?: string;
  percent?: number;
  vault?: VaultResult;
  error?: string;
}

export interface FlashcardItem {
  id: string;
  question: string;
  answer: string;
  sourceTitle: string;
  sourcePath: string;
  category?: string;
  fromMarkdownBlock: boolean;
}

export interface OnThisDayPage {
  title: string;
  extract: string;
  url: string;
}

export interface OnThisDayEvent {
  year: number;
  text: string;
  pages: OnThisDayPage[];
}

export interface OnThisDayResponse {
  dateLabel: string;
  isoDate: string;
  events: OnThisDayEvent[];
  featuredTopics: string[];
  dailyNoteTitle: string;
  dailyNoteMarkdown: string;
}
