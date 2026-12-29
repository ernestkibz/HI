import { useMemo, useState } from 'react';
import { useApp } from '../lib/context';
import {
  DEVICE_PRESETS,
  addInstance,
  createInterfaceDocument,
  instanceCss,
  makeComponent,
  resolveInstance,
  resizePreset,
  type DevicePreset,
  type InterfaceComponent,
  type InterfaceDocument,
} from '../lib/interface-design';

const STATE_FILL: Record<string, string> = {
  default: '#4f8cff',
  hover: '#2f6fe0',
  disabled: '#dfe5ef',
};

export function InterfaceDesignEditor() {
  const { notify } = useApp();
  const [document, setDocument] = useState<InterfaceDocument>(() => createInterfaceDocument('desktop'));
  const [selectedComponentId, setSelectedComponentId] = useState(() => document.components[0]?.id ?? '');
  const [selectedInstanceId, setSelectedInstanceId] = useState<string | null>(null);
  const [variantName, setVariantName] = useState('pressed');
  const [componentName, setComponentName] = useState('');

  const component = document.components.find((entry) => entry.id === selectedComponentId) ?? null;
  const instance = document.instances.find((entry) => entry.id === selectedInstanceId) ?? null;
  const resolved = useMemo(
    () => (instance ? resolveInstance(document, instance) : null),
    [document, instance],
  );
  const css = useMemo(
    () => (instance && component ? instanceCss(component, instance) : ''),
    [component, instance],
  );

  const patchComponent = (change: (component: InterfaceComponent) => InterfaceComponent) => {
    if (!component) return;
    setDocument((current) => ({
      ...current,
      components: current.components.map((entry) => (entry.id === component.id ? change(entry) : entry)),
    }));
  };

  const addVariant = () => {
    if (!component) return;
    const state = variantName.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    if (!state || component.variants.some((variant) => variant.state === state)) {
      notify('error', 'Variant name must be new and use letters, digits or hyphens');
      return;
    }
    patchComponent((current) => ({
      ...current,
      variants: [
        ...current.variants,
        {
          state,
          fill: STATE_FILL[state] ?? '#7b61ff',
          color: '#ffffff',
          border: '#5f49d2',
          radius: 8,
        },
      ],
    }));
    setVariantName('');
  };

  const addComponent = () => {
    const name = componentName.trim() || 'Component';
    const added = makeComponent(name);
    setDocument((current) => ({ ...current, components: [...current.components, added] }));
    setSelectedComponentId(added.id);
    setComponentName('');
  };

  const placeInstance = () => {
    if (!component) return;
    setDocument((current) => addInstance(current, component.id, component.variants[0]?.state ?? 'default'));
    setSelectedInstanceId(null);
  };

  const updateInstance = (change: Partial<(typeof document.instances)[number]>) => {
    if (!instance) return;
    setDocument((current) => ({
      ...current,
      instances: current.instances.map((entry) =>
        entry.id === instance.id ? { ...entry, ...change } : entry,
      ),
    }));
  };

  const removeInstance = () => {
    if (!instance) return;
    setDocument((current) => ({
      ...current,
      instances: current.instances.filter((entry) => entry.id !== instance.id),
    }));
    setSelectedInstanceId(null);
  };

  const copyCss = async () => {
    try {
      await navigator.clipboard.writeText(css);
      notify('success', 'CSS copied');
    } catch (error) {
      notify('error', 'Could not copy CSS', String(error));
    }
  };

  return (
    <div className="interface-editor">
      <div className="interface-toolbar">
        <label>
          Device
          <select
            value={document.preset}
            onChange={(event) =>
              setDocument((current) => resizePreset(current, event.target.value as DevicePreset))
            }
          >
            {Object.entries(DEVICE_PRESETS).map(([id, preset]) => (
              <option key={id} value={id}>{preset.label} · {preset.width}×{preset.height}</option>
            ))}
            <option value="custom">Custom</option>
          </select>
        </label>
        <label>
          Width
          <input
            type="number"
            value={document.width}
            disabled={document.preset !== 'custom'}
            onChange={(event) =>
              setDocument((current) => ({ ...current, preset: 'custom', width: Number(event.target.value) || 1 }))
            }
          />
        </label>
        <label>
          Height
          <input
            type="number"
            value={document.height}
            disabled={document.preset !== 'custom'}
            onChange={(event) =>
              setDocument((current) => ({ ...current, preset: 'custom', height: Number(event.target.value) || 1 }))
            }
          />
        </label>
        <button onClick={placeInstance} disabled={!component}>Add instance</button>
      </div>

      <div className="interface-grid">
        <aside className="interface-sidebar">
          <div className="eyebrow">Components</div>
          <div className="interface-list">
            {document.components.map((entry) => (
              <button
                key={entry.id}
                className={entry.id === selectedComponentId ? 'active' : ''}
                onClick={() => {
                  setSelectedComponentId(entry.id);
                  setSelectedInstanceId(null);
                }}
              >
                {entry.name} · {entry.width}×{entry.height}
              </button>
            ))}
          </div>
          <input
            placeholder="New component name"
            value={componentName}
            onChange={(event) => setComponentName(event.target.value)}
          />
          <button onClick={addComponent}>Add component</button>

          {component && (
            <>
              <div className="eyebrow">Variants · {component.name}</div>
              {component.variants.map((variant, index) => (
                <div key={variant.state} className="interface-variant-row">
                  <strong>{variant.state}</strong>
                  <input
                    type="color"
                    title="Fill"
                    value={variant.fill}
                    onChange={(event) => patchComponent((current) => ({
                      ...current,
                      variants: current.variants.map((entry, position) =>
                        position === index ? { ...entry, fill: event.target.value } : entry),
                    }))}
                  />
                  <input
                    type="color"
                    title="Text colour"
                    value={variant.color}
                    onChange={(event) => patchComponent((current) => ({
                      ...current,
                      variants: current.variants.map((entry, position) =>
                        position === index ? { ...entry, color: event.target.value } : entry),
                    }))}
                  />
                  <input
                    type="number"
                    title="Corner radius"
                    min={0}
                    max={64}
                    value={variant.radius}
                    onChange={(event) => patchComponent((current) => ({
                      ...current,
                      variants: current.variants.map((entry, position) =>
                        position === index ? { ...entry, radius: Number(event.target.value) } : entry),
                    }))}
                  />
                </div>
              ))}
              <div className="interface-inline">
                <input placeholder="variant name" value={variantName} onChange={(event) => setVariantName(event.target.value)} />
                <button onClick={addVariant}>Add variant</button>
              </div>
            </>
          )}
        </aside>

        <div className="interface-stage">
          <svg
            className="interface-canvas"
            viewBox={`0 0 ${document.width} ${document.height}`}
            role="img"
            aria-label="Interface design artboard"
          >
            <rect width={document.width} height={document.height} fill="#ffffff" />
            {document.instances.map((entry) => {
              const style = resolveInstance(document, entry);
              if (!style) return null;
              return (
                <g
                  key={entry.id}
                  className={entry.id === selectedInstanceId ? 'interface-instance selected' : 'interface-instance'}
                  onClick={(event) => {
                    event.stopPropagation();
                    setSelectedInstanceId(entry.id);
                    setSelectedComponentId(entry.componentId);
                  }}
                >
                  <rect
                    x={entry.x}
                    y={entry.y}
                    width={style.width}
                    height={style.height}
                    rx={style.radius}
                    fill={style.fill}
                    stroke={style.border}
                    strokeWidth={entry.id === selectedInstanceId ? 3 : 1}
                  />
                  <text
                    x={entry.x + style.width / 2}
                    y={entry.y + style.height / 2}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill={style.color}
                    fontFamily="sans-serif"
                    fontSize={14}
                  >
                    {style.label}
                  </text>
                </g>
              );
            })}
          </svg>
          <div className="muted small-text">
            {document.width}×{document.height} · {document.instances.length} instance(s) ·{' '}
            {document.components.length} component(s)
          </div>
        </div>

        <aside className="interface-sidebar">
          <div className="eyebrow">Instance</div>
          {!instance && <p className="muted small-text">Select an instance on the canvas.</p>}
          {instance && component && (
            <>
              <label>
                Variant
                <select
                  value={instance.state}
                  onChange={(event) => updateInstance({ state: event.target.value })}
                >
                  {component.variants.map((variant) => (
                    <option key={variant.state} value={variant.state}>{variant.state}</option>
                  ))}
                </select>
              </label>
              <label>
                Label override
                <input
                  value={instance.labelOverride ?? component.label}
                  onChange={(event) => updateInstance({ labelOverride: event.target.value })}
                />
              </label>
              <label>
                Fill override
                <input
                  type="color"
                  value={instance.colorOverride || resolved?.fill || '#4f8cff'}
                  onChange={(event) => updateInstance({ colorOverride: event.target.value })}
                />
              </label>
              <div className="interface-inline">
                <label>
                  X
                  <input
                    type="number"
                    value={instance.x}
                    onChange={(event) => updateInstance({ x: Number(event.target.value) })}
                  />
                </label>
                <label>
                  Y
                  <input
                    type="number"
                    value={instance.y}
                    onChange={(event) => updateInstance({ y: Number(event.target.value) })}
                  />
                </label>
              </div>
              <button onClick={removeInstance}>Remove instance</button>
              <div className="eyebrow">Inspect CSS</div>
              <pre className="interface-css">{css}</pre>
              <button onClick={() => void copyCss()}>Copy CSS</button>
            </>
          )}
          <p className="muted small-text">
            Components, variant styles, instances and inspect CSS are implemented. Nested frames,
            token sets, constraints, auto-layout and interactive prototype playback remain.
          </p>
        </aside>
      </div>
    </div>
  );
}
