/**
 * HI-owned interface-design model (S10 DS-13). Components own a small set of
 * visual variants; placed instances resolve a variant and may override text.
 */

export interface VariantStyle {
  state: string;
  fill: string;
  color: string;
  border: string;
  radius: number;
}

export interface InterfaceComponent {
  id: string;
  name: string;
  width: number;
  height: number;
  label: string;
  variants: VariantStyle[];
}

export interface InterfaceInstance {
  id: string;
  componentId: string;
  x: number;
  y: number;
  state: string;
  labelOverride?: string;
  colorOverride?: string;
}

export type DevicePreset = 'phone' | 'tablet' | 'desktop' | 'custom';

export interface InterfaceDocument {
  preset: DevicePreset;
  width: number;
  height: number;
  components: InterfaceComponent[];
  instances: InterfaceInstance[];
}

export interface ResolvedInstanceStyle extends VariantStyle {
  label: string;
  width: number;
  height: number;
}

export const DEVICE_PRESETS: Record<Exclude<DevicePreset, 'custom'>, { width: number; height: number; label: string }> = {
  phone: { width: 390, height: 844, label: 'Phone' },
  tablet: { width: 820, height: 1180, label: 'Tablet' },
  desktop: { width: 1440, height: 900, label: 'Desktop' },
};

let interfaceId = 0;

export function nextInterfaceId(prefix: string): string {
  interfaceId += 1;
  return `${prefix}-${Date.now().toString(36)}-${interfaceId}`;
}

export function makeComponent(name = 'Button'): InterfaceComponent {
  return {
    id: nextInterfaceId('component'),
    name,
    width: 144,
    height: 44,
    label: name,
    variants: [
      { state: 'default', fill: '#4f8cff', color: '#ffffff', border: '#3f75df', radius: 8 },
      { state: 'hover', fill: '#2f6fe0', color: '#ffffff', border: '#2458b8', radius: 8 },
      { state: 'disabled', fill: '#dfe5ef', color: '#8a96ad', border: '#c8d1e0', radius: 8 },
    ],
  };
}

export function createInterfaceDocument(preset: DevicePreset = 'desktop'): InterfaceDocument {
  const size = preset === 'custom' ? { width: 1200, height: 800 } : DEVICE_PRESETS[preset];
  return {
    preset,
    width: size.width,
    height: size.height,
    components: [makeComponent('Button')],
    instances: [],
  };
}

export function resolveInstance(
  document: InterfaceDocument,
  instance: InterfaceInstance,
): ResolvedInstanceStyle | null {
  const component = document.components.find((entry) => entry.id === instance.componentId);
  if (!component) return null;
  const variant = component.variants.find((entry) => entry.state === instance.state) ?? component.variants[0];
  if (!variant) return null;
  return {
    ...variant,
    fill: instance.colorOverride || variant.fill,
    label: instance.labelOverride ?? component.label,
    width: component.width,
    height: component.height,
  };
}

/** One variant-specific CSS rule, including pseudo-class guidance for common states. */
export function instanceCss(
  component: InterfaceComponent,
  instance: InterfaceInstance,
): string {
  const variant = component.variants.find((entry) => entry.state === instance.state) ?? component.variants[0];
  if (!variant) return '';
  const pseudo = variant.state === 'default' ? '' : `:${variant.state}`;
  return [
    `.${component.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}${pseudo} {`,
    `  display: inline-flex;`,
    `  align-items: center;`,
    `  justify-content: center;`,
    `  width: ${component.width}px;`,
    `  height: ${component.height}px;`,
    `  background-color: ${instance.colorOverride || variant.fill};`,
    `  color: ${variant.color};`,
    `  border: 1px solid ${variant.border};`,
    `  border-radius: ${variant.radius}px;`,
    `  font-family: sans-serif;`,
    `  font-size: 14px;`,
    `}`,
  ].join('\n');
}

export function addInstance(
  document: InterfaceDocument,
  componentId: string,
  state = 'default',
): InterfaceDocument {
  const component = document.components.find((entry) => entry.id === componentId);
  if (!component) return document;
  const offset = document.instances.length * 18;
  return {
    ...document,
    instances: [
      ...document.instances,
      {
        id: nextInterfaceId('instance'),
        componentId,
        x: 48 + offset,
        y: 64 + offset,
        state,
      },
    ],
  };
}

export function resizePreset(document: InterfaceDocument, preset: DevicePreset): InterfaceDocument {
  if (preset === 'custom') return { ...document, preset };
  const size = DEVICE_PRESETS[preset];
  return { ...document, preset, width: size.width, height: size.height };
}


