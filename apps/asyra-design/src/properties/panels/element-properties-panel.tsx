import { useContext, type ReactNode } from 'react'
import { UIItems, WorkspaceLayoutContext } from '../../workspace/ui-parts'
import { InspectorTemplates } from '../inspector-context'
import type { InspectorRefs } from '../inspector-contract'
import { featureEnabled } from '../../workspace-features'
import { TEXT_COMPONENT_TYPE } from '@asyra/preset'
import Header from '../header'
import TextProperties from '../text'
import Position from '../position'
import Dimension from '../dimension'
import Rotation from '../rotation'
import Fills from '../fills'
import Strokes from '../strokes'
import { useSelectionInspector } from '../../providers'

const SectionDivider = () => <div className="h-[1px] bg-white/5 my-1" />

const ElementAppearance = ({ text = false }: { text?: boolean }) => {
  return (
    <UIItems
      id="appearance"
      parts={{
        fills: featureEnabled('fills') && (
          <>
            <SectionDivider />
            <Fills />
          </>
        ),
        strokes: featureEnabled('strokes') && !text && (
          <>
            <SectionDivider />
            <Strokes />
          </>
        )
      }}
    />
  )
}

function SelectionLayout({
  editingVector,
  hosted,
  position,
  dimension,
  rotation,
  dimensionSlot,
  appearance,
  textAppearance,
  typography
}: {
  editingVector: boolean
  hosted: boolean
  position: ReactNode
  dimension: ReactNode
  rotation: ReactNode
  dimensionSlot?: ReactNode
  appearance: ReactNode
  textAppearance: ReactNode
  typography: ReactNode
}) {
  const inspector = useSelectionInspector()

  const layout = useContext(WorkspaceLayoutContext)
  const templates = useContext(InspectorTemplates)
  const empty = !inspector && (
    <div
      data-inspector-status="noSelection"
      className="flex items-center justify-center h-full"
    >
      <span className="text-[11px] text-[#555]">No selection</span>
    </div>
  )

  // Host slots and portals have their own mount lifecycle.
  if (!inspector && (hosted || layout || templates)) {
    return empty
  }

  const sizeRow = inspector?.dimensionsUnavailable ? (
    <p>Size editing is unavailable for this selection.</p>
  ) : (
    dimension
  )

  return (
    <>
      {empty}
      <div hidden={!inspector} inert={!inspector}>
        <div className="flex flex-col">
          <UIItems
            id="selectionProperties"
            parts={{
              selectionHeading: inspector && (
                <Header label={editingVector ? 'Vector' : inspector.title} />
              ),
              geometry: featureEnabled('geometry') && (
                <div
                  data-inspector-section="geometry"
                  className="grid grid-cols-1 w-full pb-2"
                >
                  <UIItems
                    id="geometry"
                    parts={{
                      positionRow: position,
                      dimensionRow: dimensionSlot ?? sizeRow,
                      rotationRow: rotation
                    }}
                  />
                </div>
              ),
              typography: inspector && typography,
              appearance:
                inspector &&
                (inspector.singleType === TEXT_COMPONENT_TYPE
                  ? textAppearance
                  : appearance)
            }}
          />
        </div>
      </div>
    </>
  )
}

// Geometry fields subscribe to their own values. Selection membership only
// decides which sections are mounted and what the heading says.
export default function ElementPropertiesPanel({
  editingVector,
  inspectorRefs
}: {
  editingVector: boolean
  inspectorRefs?: InspectorRefs
}) {
  return (
    <SelectionLayout
      editingVector={editingVector}
      hosted={!!inspectorRefs}
      position={
        inspectorRefs?.positionRow ? (
          <div ref={inspectorRefs.positionRow} />
        ) : (
          <Position />
        )
      }
      dimension={<Dimension />}
      dimensionSlot={
        inspectorRefs?.dimensionRow ? (
          <div ref={inspectorRefs.dimensionRow} />
        ) : undefined
      }
      rotation={<Rotation />}
      appearance={<ElementAppearance />}
      textAppearance={<ElementAppearance text />}
      typography={featureEnabled('text') && <TextProperties />}
    />
  )
}
