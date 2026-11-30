import { FileIcon } from '@react-symbols/icons/utils'
import { FOLDER_OPEN_PATH, FOLDER_PATH } from './NavigationIcon'
import './project-file-icon.css'

/** The shared expanded-folder glyph from NavigationIcon; sized by each control. `closed` marks a static label without a browse action. */
export function ProjectFolderIcon({ className = '', closed = false }: { className?: string; closed?: boolean }): React.JSX.Element {
  return <svg className={`project-folder-icon ${className}`.trim()} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={closed ? FOLDER_PATH : FOLDER_OPEN_PATH} /></svg>
}

/** Filename-based visual shared by the directory, search results and current-file tabs. */
export function ProjectFileIcon({ fileName }: { fileName: string }): React.JSX.Element {
  return <FileIcon
    fileName={fileName}
    autoAssign={false}
    width={16}
    height={16}
    className="project-file-icon"
    aria-hidden="true"
    focusable="false"
  />
}
