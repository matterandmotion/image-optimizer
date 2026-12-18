<script lang="ts">
  import { tick } from 'svelte'
  import { formatBytes, formatList } from './lib/format'
  import { ROLE_WIDTHS, type PlanSettings, type Role } from './lib/plan'
  import { announcer } from './ui/announce.svelte'
  import { App, type Item } from './ui/app.svelte'
  import { Offline } from './ui/offline.svelte'
  import Compare from './ui/Compare.svelte'
  import FileRow from './ui/FileRow.svelte'
  import { canSaveToFolder, filesFromDataTransfer, save, type FolderResult } from './ui/files'
  import { copy, MASTER_WIDTHS, MODES, QUALITIES, ROLES } from './ui/options'
  import Segmented from './ui/Segmented.svelte'
  import Select from './ui/Select.svelte'
  import SourceLink from './ui/SourceLink.svelte'

  const app = new App()
  const offline = new Offline()

  let input: HTMLInputElement
  let dropzone: HTMLButtonElement | undefined = $state()
  let nextButton: HTMLButtonElement | undefined = $state()
  let table: HTMLTableElement | undefined = $state()
  let dragging = $state(false)
  let zipping = $state(false)
  let copied = $state(false)
  let saving = $state(false)
  let note = $state<{ text: string; error: boolean } | null>(null)
  let noteTimer: ReturnType<typeof setTimeout> | undefined

  const summary = $derived(describe(app.settings))
  const totals = $derived(app.totals)
  const done = $derived(app.done.length)
  const failed = $derived(app.items.filter((i) => i.status === 'error').length)
  const toOptimize = $derived(app.toOptimize)
  const optimizing = $derived(app.optimizing)
  /** Everything is made with the current settings: the files can be downloaded. */
  const finished = $derived(done > 0 && !toOptimize && !optimizing)
  const progress = $derived(describeProgress(app.items.length - failed))

  // One button for the next step, Optimize and then Download ZIP, so focus stays put between them.
  const next = $derived(
    optimizing
      ? { label: 'Optimizing…', disabled: true }
      : toOptimize
        ? {
            label: `Optimize ${toOptimize} ${toOptimize === 1 ? 'image' : 'images'}`,
            disabled: false,
          }
        : done
          ? { label: zipping ? 'Preparing…' : 'Download ZIP', disabled: zipping }
          : { label: 'Optimize', disabled: true },
  )

  function describeProgress(count: number): string {
    const parts = []
    if (count)
      parts.push(
        optimizing || (done && done < count)
          ? `${done} of ${count} done`
          : done
            ? `${done} done`
            : `${count} ${count === 1 ? 'image' : 'images'}`,
      )
    if (failed) parts.push(`${failed} couldn’t be read`)
    return parts.join(' · ')
  }

  function step() {
    if (next.disabled) return
    if (toOptimize) app.optimize()
    else void downloadZip()
  }

  async function stop() {
    app.stop()
    await tick()
    nextButton?.focus()
  }

  function describe(s: PlanSettings): string {
    if (s.mode === 'master')
      return `One file per image, for a CMS or site builder that makes its own sizes. Photos: high-quality JPEG (PNG if transparent), up to ${s.masterWidth} px on the longest side. Graphics and screenshots: PNG, up to ${s.masterWidth} px wide.`
    const set = (role: Role, format: string) =>
      `${formatList(ROLE_WIDTHS[role])} px versions as ${format}`
    const graphics = set('graphic', 'lossless WebP with a PNG fallback')
    // Tall hero photos stop where their height reaches the largest width (see planVariants).
    const tall = s.role === 'hero' ? `, no taller than ${Math.max(...ROLE_WIDTHS.hero)} px` : ''
    return s.role === 'graphic'
      ? `${graphics}. Never larger than the original.`
      : `Photos: ${set(s.role, 'AVIF with a JPEG fallback')}${tall}. Graphics and screenshots: ${graphics}. Never larger than the original.`
  }

  async function copyAll() {
    if (await copy(app.allSnippets())) {
      copied = true
      announcer.say('Copied to the clipboard.')
      setTimeout(() => (copied = false), 1500)
    }
  }

  // Removing a row takes the focused button with it. Move focus to the Remove button now in
  // its place (or the one before), or to the drop zone once the list is empty.
  async function remove(item: Item) {
    const index = app.items.indexOf(item)
    app.remove(item)
    await tick()
    const buttons = table?.querySelectorAll<HTMLElement>('[data-remove]') ?? []
    ;(buttons[Math.min(index, buttons.length - 1)] ?? dropzone)?.focus()
  }

  async function clear() {
    app.clear()
    await tick()
    dropzone?.focus()
  }

  async function downloadZip() {
    zipping = true
    try {
      save(await app.zip(), 'images.zip')
    } finally {
      zipping = false
    }
  }

  // Called straight from the click, so the folder picker still has the user's gesture.
  async function saveFolder() {
    saving = true
    try {
      const result = await app.saveToFolder()
      if (result) show(describeSave(result), false)
    } catch (e) {
      show(`Couldn’t save: ${e instanceof Error ? e.message : String(e)}`, true)
    } finally {
      saving = false
    }
  }

  function describeSave({ folder, written, replaced, kept }: FolderResult): string {
    let text = `Saved ${written} ${written === 1 ? 'file' : 'files'} to “${folder}”`
    text += replaced ? `, replacing ${replaced}.` : '.'
    if (kept.length)
      text += ` The folder’s own ${formatList(kept)} ${kept.length === 1 ? 'wasn’t' : 'weren’t'} replaced.`
    return text
  }

  function show(text: string, error: boolean) {
    note = { text, error }
    clearTimeout(noteTimer)
    noteTimer = setTimeout(() => (note = null), 8000)
  }

  function ondragover(e: DragEvent) {
    if (!e.dataTransfer?.types.includes('Files')) return
    e.preventDefault()
    dragging = true
  }

  async function ondrop(e: DragEvent) {
    if (!e.dataTransfer?.types.includes('Files')) return
    e.preventDefault()
    dragging = false
    app.add(await filesFromDataTransfer(e.dataTransfer))
  }

  const button =
    'rounded-md px-3 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-40 aria-disabled:cursor-default aria-disabled:opacity-40'
  const secondary = `${button} border border-neutral-200 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900`
  const primary = `${button} bg-neutral-900 text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200`
</script>

<svelte:window
  {ondragover}
  {ondrop}
  ondragleave={(e) => {
    if (e.relatedTarget === null) dragging = false
  }}
  onpaste={(e) => app.add([...(e.clipboardData?.files ?? [])])}
/>

<input
  bind:this={input}
  type="file"
  multiple
  accept="image/*,.heic,.heif,.avif,.tif,.tiff"
  class="hidden"
  onchange={(e) => {
    app.add([...(e.currentTarget.files ?? [])])
    e.currentTarget.value = ''
  }}
/>

<div class="mx-auto flex min-h-dvh max-w-6xl flex-col px-4 py-6 sm:px-6">
  <header class="flex items-baseline justify-between gap-4">
    <h1 class="text-base font-semibold">Image Optimizer</h1>
    {#if done}
      <p class="text-sm text-neutral-500 tabular-nums dark:text-neutral-400">
        {formatBytes(totals.original)} → {formatBytes(totals.output)}
      </p>
    {/if}
  </header>

  <main class="mt-6 flex flex-1 flex-col">
    {#if app.items.length === 0}
      <button
        bind:this={dropzone}
        type="button"
        onclick={() => input.click()}
        class={[
          'flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 motion-reduce:transition-none',
          dragging
            ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/30'
            : 'border-neutral-300 hover:border-neutral-400 dark:border-neutral-700 dark:hover:border-neutral-600',
        ]}
      >
        <span class="text-lg font-medium">Drop images here</span>
        <span class="mt-1 text-sm text-neutral-500 dark:text-neutral-400"
          >or choose files. Folders and pasting work too.</span
        >
      </button>
    {:else}
      <div class="flex flex-wrap items-center gap-2">
        <Segmented
          label="Output"
          value={app.settings.mode}
          options={MODES}
          disabled={optimizing}
          onchange={(mode) => app.set({ mode })}
        />
        {#if app.settings.mode === 'responsive'}
          <Select
            label="Role"
            value={app.settings.role}
            options={ROLES}
            disabled={optimizing}
            onchange={(role) => app.set({ role })}
          />
          <Select
            label="Quality"
            value={app.settings.quality}
            options={QUALITIES}
            disabled={optimizing}
            onchange={(quality) => app.set({ quality })}
          />
        {:else}
          <Select
            label="Max size"
            value={app.settings.masterWidth}
            options={MASTER_WIDTHS}
            disabled={optimizing}
            onchange={(masterWidth) => app.set({ masterWidth })}
          />
        {/if}
        <!-- The actions wrap as one group, after the settings. -->
        <div class="flex flex-wrap gap-2 sm:ml-auto">
          <button type="button" class={secondary} onclick={() => input.click()}>Add images</button>
          {#if optimizing}
            <button type="button" class={secondary} onclick={stop}>Stop</button>
          {:else if finished}
            {#if app.settings.mode === 'responsive'}
              <button type="button" class={secondary} onclick={copyAll}>
                {copied ? 'Copied' : `Copy ${app.settings.markup === 'jsx' ? 'JSX' : 'HTML'}`}
              </button>
            {/if}
            {#if canSaveToFolder}
              <button type="button" class={secondary} disabled={saving} onclick={saveFolder}>
                {saving ? 'Saving…' : 'Save to folder'}
              </button>
            {/if}
          {/if}
          <!-- aria-disabled, not disabled: a disabled button would drop focus. -->
          <button
            bind:this={nextButton}
            type="button"
            class={primary}
            aria-disabled={next.disabled}
            onclick={step}
          >
            {next.label}
          </button>
        </div>
      </div>

      <p
        role="status"
        class={note
          ? ['mt-3 text-sm', note.error ? 'text-red-600 dark:text-red-400' : 'font-medium']
          : 'sr-only'}
      >
        {#if note}{note.text}{/if}
      </p>
      <p class="mt-3 text-sm text-neutral-500 dark:text-neutral-400">{summary}</p>

      <!-- Fixed column widths (set on the header cells), so nothing shifts while files process. -->
      <table bind:this={table} class="mt-4 w-full table-fixed text-sm">
        <thead class="text-neutral-500 dark:text-neutral-400">
          <tr class="border-b border-neutral-200 dark:border-neutral-800">
            <th class="py-2 pr-3 text-left font-medium">File</th>
            <th class="hidden w-24 px-3 text-right font-medium sm:table-cell">Original</th>
            <th
              class="w-20 px-3 text-right font-medium sm:w-24"
              title="The file a browser downloads at the largest size"
            >
              Largest
            </th>
            <th class="hidden w-20 px-3 text-right font-medium sm:table-cell">Saved</th>
            <th class="w-20 pl-3 text-left font-medium sm:w-36">Status</th>
            <th class="w-9"><span class="sr-only">Remove</span></th>
          </tr>
        </thead>
        <tbody>
          {#each app.items as item (item.id)}
            <FileRow
              {item}
              role={app.roleFor(item)}
              snippet={app.snippet(item)}
              path={app.settings.path}
              markup={app.settings.markup}
              placeholder={app.settings.placeholder}
              locked={optimizing}
              onsnippet={(patch) => app.setSnippet(patch)}
              onrole={(role) => app.setRole(item, role)}
              oncompare={(output) => app.compare(item, output)}
              onremove={() => remove(item)}
            />
          {/each}
        </tbody>
      </table>

      <div
        class="mt-4 flex items-center justify-between gap-4 text-sm text-neutral-500 tabular-nums dark:text-neutral-400"
        aria-live="polite"
      >
        <span>{progress}</span>
        <span class="flex items-center gap-4">
          {#if done && totals.original > totals.output}
            <span
              >Saved <span class="font-semibold text-neutral-900 dark:text-neutral-100"
                >{formatBytes(totals.original - totals.output)}</span
              ></span
            >
          {/if}
          <button
            type="button"
            class="hover:text-neutral-900 dark:hover:text-neutral-100"
            onclick={clear}>Clear</button
          >
        </span>
      </div>
    {/if}
    <p role="status" class="sr-only">{announcer.text}</p>
  </main>

  <footer
    class="mt-auto flex flex-wrap justify-between gap-x-6 gap-y-1 pt-10 text-sm text-neutral-500 dark:text-neutral-400"
  >
    <p>
      Files are processed on this device and never uploaded.{offline.ready ? ' Works offline.' : ''}
    </p>
    <div class="flex flex-wrap gap-x-6 gap-y-1">
      {#if offline.update}
        <p>
          A new version is ready.
          <button
            type="button"
            class="font-medium text-neutral-900 hover:underline dark:text-neutral-100"
            onclick={() => offline.apply()}
            >{app.items.length ? 'Reload (clears the list)' : 'Reload'}</button
          >
        </p>
      {/if}
      <SourceLink />
    </div>
  </footer>
</div>

{#if app.comparing}
  <Compare
    item={app.comparing.item}
    output={app.comparing.output}
    original={app.comparing.original}
    onclose={() => (app.comparing = null)}
  />
{/if}

{#if dragging && app.items.length}
  <div
    aria-hidden="true"
    class="pointer-events-none fixed inset-3 flex items-center justify-center rounded-lg border-2 border-dashed border-blue-600 bg-white/70 text-lg font-medium dark:bg-neutral-950/70"
  >
    Drop to add images
  </div>
{/if}
