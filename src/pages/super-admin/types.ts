/** Shared types of the admin panel (Super Admin dashboard and its sections). */

export type ActiveSection = 'subject-question' | 'settings' | 'role-management';

export interface Subject {
  value: string;
  label: string;
  code: string;
  workspaceCount: number;
  status?: number;
  guidelinepath?: string | null;
}

export interface MarksSchemaCard {
  subjectCode: string;
  subjectName: string;
  guidelinepath: string;
}

export interface Organization {
  organizationid: number;
  organizationname: string;
  organizationcode: string;
}

/** A customer-details row as the customer dropdowns read it (code/name, or id/name). */
export interface CustomerOption {
  customercode?: string;
  customername?: string;
  id?: string;
  name?: string;
}

export interface SubjectRow {
  subjectid: number;
  subjectcode: string;
  subjectname: string;
  kbpath: string | null;
  guidelinepath: string | null;
  workspacecount: number;
  status?: number;
  isReady?: number;
}

export interface SubQuestionEntry {
  id: number;
  text: string;
  marks: number;
  rubrics: { text: string; score: number }[];
}

export interface QuestionEntry {
  id: number;
  text: string;
  marks: number;
  rubrics: { text: string; score: number }[];
  subQuestions: SubQuestionEntry[];
}

export type WorkflowStageKey = 'segmentation' | 'indexing' | 'ocr' | 'evaluation';

export interface WorkflowCombination {
  label: string;
  stages: { segmentation: boolean; indexing: boolean; ocr: boolean; evaluation: boolean };
  /** Offered in Standalone Mode (single-stage configurations only). */
  standalone?: boolean;
  /** Offers the Image / Audio upload choice. */
  audio?: boolean;
}

/**
 * DTOs for the AIMarkingAPI config endpoints SettingsSection calls.
 * `cycleId` (number) was removed from the save/get contracts in favour of
 * `cycleCode` (string) - the specific cycle's code (e.g. "CYCLE1"), not a
 * numeric id - bound here to the "Cycles" card grid's `selectedCycleInstanceCode`,
 * not a plain numeric <input>. `cycleTypeId` stays numeric; it comes from the
 * "Select Cycle" dropdown (`get-cycle-info`, see `selectedCycleTypeId`).
 */
export interface SaveConfigInfoRequest {
  orgCode: string;
  custCode: string;
  appCode: string;
  configSetting: Record<string, unknown>;
  yearCode: string;
  cycleTypeId: number | null;
  cycleCode: string;
}

export interface DeleteConfigInfoRequest {
  orgCode: string;
  custCode: string;
  appCode: string;
  yearCode: string;
  // No cycleTypeId - removed from the stored procedure, must not be sent.
  cycleCode: string;
}

/** Accent colour of a Config Settings section card; see SETTINGS_ACCENT_STYLES. */
export type SettingsAccent = 'blue' | 'indigo' | 'amber' | 'purple' | 'teal';

/** One actual cycle (Cycle 1, Cycle 2 …) of a cycle type within a year. */
export type CycleInstanceOption = { cycleid: string; cyclename: string; cyclecode: string; yearcode: string; cycletypeid: string };

/** Year, cycle type and actual cycle picked in a dialog, with display names. */
export type CycleScope = {
  yearCode: string;
  yearName: string;
  cycleTypeId: string;
  cycleTypeName: string;
  /** The actual cycle (Cycle 1 …); empty until its list has loaded. */
  cycleCode: string;
  cycleName: string;
};
