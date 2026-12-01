import { ProjectControls } from '../projects/project-controls'
import { WorkspaceHeader } from './workspace-header'
import { useWorkbenchField } from './workbench-context'

export function WorkbenchHeader() {
  const resources = useWorkbenchField('resources')

  const ready = useWorkbenchField('ready')

  const unsavedRunCount = useWorkbenchField('unsavedRunCount')

  return (
    <WorkspaceHeader title="Robot workcell experiments">
      <a href="?example=wafer">Etching case</a>
      {resources && (
        <ProjectControls
          session={resources.session}
          ready={ready}
          unsavedRunCount={unsavedRunCount}
        />
      )}
    </WorkspaceHeader>
  )
}
