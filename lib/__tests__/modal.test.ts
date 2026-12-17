import { ESLint } from 'eslint'
import { expect, it } from 'vitest'

const eslint = new ESLint()

it.each([
  '<dialog />',
  '<div role="alertdialog" />',
  '<div role="dialog" />',
  '<div className="fixed inset-0 bg-black/40" />',
  'element.showModal()',
])('rejects modal bypass %s', async source => {
  const [result] = await eslint.lintText(source, { filePath: 'components/Bypass.tsx' })
  expect(result.messages.map(message => message.message)).toContain('Use the shared <Modal> for dialogs.')
})

it('allows the shared component', async () => {
  const [result] = await eslint.lintText(
    'import Modal from "./Modal"; export default function Example() { return <Modal /> }',
    { filePath: 'components/Example.tsx' },
  )
  expect(result.errorCount).toBe(0)
})
