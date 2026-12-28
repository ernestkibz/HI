/**
 * HI PDF form model on top of pdf-lib's AcroForm API.
 *
 * Detection, reading and filling of AcroForm fields: text, checkbox, radio,
 * dropdown and option-list fields. Signature and push-button fields are
 * detected and shown, but are not filled.
 */
import {
  PDFButton,
  PDFCheckBox,
  PDFDocument,
  PDFDropdown,
  PDFOptionList,
  PDFRadioGroup,
  PDFSignature,
  PDFTextField,
} from 'pdf-lib';

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export type PdfFormFieldKind =
  | 'text'
  | 'checkbox'
  | 'radio'
  | 'dropdown'
  | 'optionlist'
  | 'signature'
  | 'button'
  | 'unknown';

export interface PdfFormField {
  name: string;
  kind: PdfFormFieldKind;
  readOnly: boolean;
  required: boolean;
  text?: string;
  checked?: boolean;
  selected?: string[];
  options?: string[];
  multiline?: boolean;
}

export type PdfFormValues = Record<string, string | boolean | string[]>;

function collectFields(doc: PDFDocument): PdfFormField[] {
  return doc.getForm().getFields().map((field) => {
    const base = {
      name: field.getName(),
      readOnly: field.isReadOnly(),
      required: field.isRequired(),
    };
    if (field instanceof PDFTextField) {
      return { ...base, kind: 'text' as const, text: field.getText() ?? '', multiline: field.isMultiline() };
    }
    if (field instanceof PDFCheckBox) {
      return { ...base, kind: 'checkbox' as const, checked: field.isChecked() };
    }
    if (field instanceof PDFRadioGroup) {
      const selected = field.getSelected();
      return {
        ...base,
        kind: 'radio' as const,
        selected: selected ? [selected] : [],
        options: field.getOptions(),
      };
    }
    if (field instanceof PDFDropdown) {
      return {
        ...base,
        kind: 'dropdown' as const,
        selected: field.getSelected(),
        options: field.getOptions(),
      };
    }
    if (field instanceof PDFOptionList) {
      return {
        ...base,
        kind: 'optionlist' as const,
        selected: field.getSelected(),
        options: field.getOptions(),
      };
    }
    if (field instanceof PDFSignature) return { ...base, kind: 'signature' as const };
    if (field instanceof PDFButton) return { ...base, kind: 'button' as const };
    return { ...base, kind: 'unknown' as const };
  });
}

export async function readPdfFormFields(base64: string): Promise<PdfFormField[]> {
  const doc = await PDFDocument.load(base64ToBytes(base64), {
    ignoreEncryption: true,
    updateMetadata: false,
  });
  return collectFields(doc);
}

export function initialPdfFormValues(fields: PdfFormField[]): PdfFormValues {
  const values: PdfFormValues = {};
  for (const field of fields) {
    if (field.kind === 'text') values[field.name] = field.text ?? '';
    else if (field.kind === 'checkbox') values[field.name] = field.checked ?? false;
    else if (field.kind === 'radio') values[field.name] = field.selected?.[0] ?? '';
    else if (field.kind === 'dropdown' || field.kind === 'optionlist') values[field.name] = field.selected ?? [];
  }
  return values;
}

/** Apply the supplied values to the form fields and return a new PDF byte array. */
export async function fillPdfFormFields(base64: string, values: PdfFormValues): Promise<Uint8Array> {
  const doc = await PDFDocument.load(base64ToBytes(base64), {
    ignoreEncryption: true,
    updateMetadata: false,
  });
  const form = doc.getForm();
  for (const field of form.getFields()) {
    const name = field.getName();
    if (!(name in values)) continue;
    const value = values[name];
    if (field instanceof PDFTextField) {
      if (typeof value === 'string') field.setText(value.trim() ? value : undefined);
    } else if (field instanceof PDFCheckBox) {
      if (typeof value === 'boolean') {
        if (value) field.check();
        else field.uncheck();
      }
    } else if (field instanceof PDFRadioGroup) {
      const selected = Array.isArray(value) ? value[0] : value;
      if (typeof selected === 'string' && selected) field.select(selected);
    } else if (field instanceof PDFDropdown || field instanceof PDFOptionList) {
      const selected = Array.isArray(value) ? value : typeof value === 'string' && value ? [value] : [];
      if (selected.length) field.select(selected);
      else field.clear();
    }
  }
  return doc.save();
}
