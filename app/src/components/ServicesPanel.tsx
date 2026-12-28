import { Icon } from './Icon';
import { Modal } from './Overlays';
import { useApp } from '../lib/context';
import { SHARED_INFRASTRUCTURE } from '../lib/types';
import Infrastructure from '../workspaces/Infrastructure';

/**
 * Shared Infrastructure is the platform-services and administration layer. It
 * is reachable from the shell and from Settings, never as a seventh workspace.
 */
export function ServicesPanel() {
  const { openOverlay } = useApp();
  return (
    <Modal wide className="services-modal" onClose={() => openOverlay(null)}>
      <div className="pane-heading services-head">
        <div>
          <div className="eyebrow">Platform services · administration layer</div>
          <h2 className="serif">{SHARED_INFRASTRUCTURE.name}</h2>
          <p className="muted">{SHARED_INFRASTRUCTURE.description}</p>
        </div>
        <button type="button" className="icon-btn" onClick={() => openOverlay(null)} title="Close shared services">
          <Icon name="close" size={16} />
        </button>
      </div>
      <div className="services-body">
        <Infrastructure />
      </div>
    </Modal>
  );
}
