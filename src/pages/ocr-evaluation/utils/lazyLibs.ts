// JSZip (reading/creating .zip files) and ExcelJS (the Excel export) are large
// and only needed for those actions, so they are downloaded on first use.
export const loadJSZip = async () => (await import("jszip")).default
export const loadExcelJS = async () => (await import("exceljs")).default
