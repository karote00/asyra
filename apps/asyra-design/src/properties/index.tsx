import { UIItems } from '../workspace/ui-parts'
import type { InspectorRefs } from './inspector-contract'
import { featureEnabled } from '../workspace-features'
import React from 'react'
import { COLUMN_WIDTH } from '../constants'
import { usePathEditingVectorId, useSelectedVectorPoint } from '../providers'
import ElementPropertiesPanel from './panels/element-properties-panel'
import VectorPointPropertiesPanel from './panels/vector-point-properties-panel'

const Properties = ({
  slotRef,
  inspectorRefs
}: {
  inspectorRefs?: InspectorRefs
  slotRef?: (node: HTMLDivElement | null) => void
}) => {
  const pathEditingVectorId = usePathEditingVectorId()
  const selectedVectorPoint = useSelectedVectorPoint()
  const showVectorPoint =
    !!selectedVectorPoint &&
    !!pathEditingVectorId &&
    pathEditingVectorId === selectedVectorPoint.elementId
  const vector = featureEnabled('pen') && showVectorPoint

  return (
    <div
      className={`w-${COLUMN_WIDTH} z-10 overflow-y-auto text-white`}
      style={{
        gridArea: 'right-sidebar',
        background: '#252525',
        borderLeft: '1px solid #1a1a1a'
      }}
      data-editor-panel="properties"
      data-testid="properties-panel"
    >
      <UIItems
        id="properties"
        parts={{
          inspectorExtensions: slotRef && (
            <div
              ref={slotRef}
              data-ui-slot="properties.top"
              className="flex flex-wrap"
            />
          ),
          selectionProperties: !vector && (
            <ElementPropertiesPanel
              editingVector={!!pathEditingVectorId}
              inspectorRefs={inspectorRefs}
            />
          ),
          vectorPoint: vector && <VectorPointPropertiesPanel title="Vector" />
        }}
      />
    </div>
  )
}

export default Properties
