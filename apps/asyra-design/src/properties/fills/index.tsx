import { MIXED_STRING } from '@asyra/utils'
import { useFills, useSelectionInspector } from '../../providers'
import { fillApis, selectionApis } from '../../common-apis'
import FillList from './list'

const Fills = () => {
  const fillsValue = useFills()
  const ownerElementId = useSelectionInspector()?.ownerId ?? null
  const mixed = fillsValue === MIXED_STRING
  const fills = mixed ? [] : fillsValue

  const handleAddFill = () => {
    fillApis.addFills(selectionApis.getSelectedIds())
  }

  const handleRemoveFill = (index: number) => {
    if (index < 0 || index >= fills.length) {
      return
    }

    fillApis.removeFills(
      fillApis.getFillTargetsAtIndex(selectionApis.getSelectedIds(), index)
    )
  }

  return (
    <FillList
      fills={fills}
      ownerElementId={ownerElementId}
      mixed={mixed}
      onAdd={handleAddFill}
      onRemoveFill={handleRemoveFill}
    />
  )
}

export default Fills
