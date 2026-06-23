import { source } from '@/lib/source';

type Page = ReturnType<typeof source.getPages>[number];

// Render a docs page as plain markdown for LLMs/agents.
export async function getLLMText(page: Page) {
  const content = await page.data.getText('raw');
  return `# ${page.data.title} (${page.url})

${content}`;
}
