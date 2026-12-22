import { buildSync } from 'esbuild'
import { test, expect, tab, group, panel, child, drag } from './fixtures.mjs'

const source = buildSync({
  stdin: {
    resolveDir: process.cwd(),
    loader: 'jsx',
    contents: `
    import React,{createContext,useContext,StrictMode} from 'react'
    import {createRoot} from 'react-dom/client'
    import {PanelStore,split,stack,workspace} from '@dexagonal/panels'
    import {Panels} from '@dexagonal/panels-react'

    const Context=createContext('lost')
    const store=new PanelStore(workspace(split('x',.5,stack('a','c'),stack('b'))),{a:{},b:{},c:{drag:false}})
    const options={panels:{a:{title:'Alpha'},b:{title:'Beta'},c:{title:'Gamma'}}}
    const components={
       Header:({children})=><>{children}</>,
       Tab:({label})=><span className="custom-tab">{useContext(Context)+' '+label}</span>,
       DragHandle:()=><span className="grip">::</span>,
       Surface:({id})=><span className="surface" data-name={id}/>,
       Divider:()=><span className="divider">·</span>,
       Menu:({children})=><><span className="hint">Custom menu</span>{children}</>,
       Actions:({children,id,host})=><><button onClick={()=>host.select(id,true)}>Select</button>{children}</>,
       DropIndicator:({label})=><span className="preview">{label}</span>,
    }
    const root=createRoot(document.body.appendChild(document.createElement('main')))
    document.querySelector('main').style.cssText='width:960px;height:540px'
    const render=(appearance,parts=components)=>root.render(<StrictMode><Context.Provider value="Panel">
      <Panels options={options} components={parts} store={store} appearance={appearance}>
        {id=><input aria-label={id} defaultValue={id}/>}
      </Panels>
    </Context.Provider></StrictMode>)
    window.render=render
    window.replaceHeader=()=>render({}, {Header:({label})=><span className="title">{label}</span>})
    window.stopPanels=()=>root.unmount()
    render({defaults:{tabs:{style:'boxed'}}})
  `,
  },
  define: { 'process.env.NODE_ENV': '"development"' },
  bundle: true,
  write: false,
}).outputFiles[0].text
test('custom React controls keep context, permissions and menu focus in both windows', async ({
  page: p,
  context,
}) => {
  const errors = []
  const observe = (page) => page.on('pageerror', (err) => errors.push(err.message))
  observe(p)
  context.on('page', observe)
  await p.addStyleTag({ path: 'packages/dom/src/style.css' })
  await p.addScriptTag({ content: source })
  await expect(tab(p, 'a')).toHaveText('Panel Alpha')
  await expect(p.locator('.surface')).toHaveCount(2)
  await expect(p.locator('.divider')).toHaveCount(1)
  await expect(tab(p, 'c')).not.toHaveAttribute('draggable', 'true')
  await group(p, 'b').getByText('Select').click()
  await expect(tab(p, 'b')).toBeFocused()
  const checkMenu = async (page, id) => {
    const trigger = group(page, id).locator('[data-action=menu]')
    await trigger.click()
    await expect(page.locator('.hint')).toBeVisible()
    const items = page.getByRole('menuitem')
    await expect(items.first()).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(items.nth(1)).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
  }
  await checkMenu(p, 'a')
  await panel(p, 'b').locator('input').fill('untouched')
  const other = await child(p, 'b')
  await expect(tab(other, 'b')).toHaveText('Panel Beta')
  await expect(panel(other, 'b').locator('input')).toHaveValue('untouched')
  await checkMenu(other, 'b')
  await other.close()
  await expect(panel(p, 'b')).toBeVisible()
  await drag(p, tab(p, 'a'), panel(p, 'b'))
  await expect(p.locator('.preview')).toBeVisible()
  await p.mouse.up()
  await expect(p.locator('.preview')).toHaveCount(0)
  await p.evaluate(() => window.stopPanels())
  await expect(p.locator('.dx-surface')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a React header without controls returns keyboard focus to the panel', async ({ page }) => {
  await page.addStyleTag({ path: 'packages/dom/src/style.css' })
  await page.addScriptTag({ content: source })
  await expect(tab(page, 'a')).toHaveText('Panel Alpha')
  await tab(page, 'a').focus()
  await page.evaluate(() => window.replaceHeader())
  await expect(group(page, 'a').locator('.title')).toBeVisible()
  await expect(panel(page, 'a')).toBeFocused()
})

test('custom menu content can grow after mounting without clipping the last item', async ({ page }) => {
  await page.addStyleTag({ path: 'packages/dom/src/style.css' })
  await page.addScriptTag({ content: source })
  await group(page, 'b').locator('[data-action=menu]').click()
  await page.locator('.hint').evaluate((el) => {
    el.style.cssText = 'display:block;height:260px'
  })
  await expect
    .poll(async () =>
      page
        .locator('.dx-menu')
        .evaluate(
          (el) =>
            el.getBoundingClientRect().bottom <= el.parentElement.getBoundingClientRect().bottom + 1,
        ),
    )
    .toBe(true)
})
