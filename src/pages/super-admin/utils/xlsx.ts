// SheetJS is only needed when a file is imported, so it is downloaded on first use.
export const loadXlsx = () => import('xlsx');
