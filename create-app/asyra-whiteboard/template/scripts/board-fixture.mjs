// Clone the actual registered property slots, including units and scale.
export function createFixtureWriter(core, template) {
  const { props } = core
  const base = props[template.props['board-data']]
  const position = props[template.props.position]
  const dimension = props[template.props.dimension]

  for (const key of Object.values(template.props)) {
    Reflect.deleteProperty(props, key)
  }

  return (id, propertyId, values) => {
    const refs = {
      position: 'position-' + id,
      dimension: 'dimension-' + id,
      'board-data': propertyId
    }
    const {
      x,
      y,
      rotation = position.rotation,
      width = dimension.width,
      height = dimension.height,
      ...board
    } = values

    core.sceneTree.elements[id] = { ...template, id, props: refs }
    props[refs.position] = { ...position, id: refs.position, x, y, rotation }
    props[refs.dimension] = { ...dimension, id: refs.dimension, width, height }
    props[propertyId] = { ...base, ...board, id: propertyId }
  }
}
