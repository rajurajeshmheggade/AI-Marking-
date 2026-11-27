/**
 * Strips ids and rubrics out of parsed markdown items, keeping only what the
 * save-questions endpoint reads.
 */
const cleanQuestionItems = (data: any[]): any[] => data.map((item: any) => {
  const cleaned: any = {};
  if (item.text !== undefined) cleaned.text = item.text;
  if (item.marks !== undefined) cleaned.marks = item.marks;
  if (Array.isArray(item.subQuestions) && item.subQuestions.length > 0) {
    cleaned.subQuestions = cleanQuestionItems(item.subQuestions);
  }
  return cleaned;
});

/** Turns parseMarkdownToQuestions output into the save-questions payload. */
export const buildQuestionsPayload = (parsedQuestions: any[]) => parsedQuestions.map((q: any) => {
  let rawJson: any;
  try {
    rawJson = typeof q['Question JSON'] === 'string' ? JSON.parse(q['Question JSON']) : q['Question JSON'];
  } catch {
    rawJson = [];
  }
  const cleanedItems: any[] = Array.isArray(rawJson) ? cleanQuestionItems(rawJson) : [];
  return {
    questionLabel: String(q['Question Label']),
    questionText: cleanedItems,
    marks: q['Max Score'] || 0,
  };
});
