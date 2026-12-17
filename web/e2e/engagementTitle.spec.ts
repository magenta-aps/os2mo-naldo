import { expect, test } from "@playwright/test"
import {
  blockMutations,
  login,
  pickFirstOption,
  resolveFixture,
  searchAndPick,
  submitForm,
} from "./helpers"

const JOB_FUNCTION = /^\s*(Stillingsbetegnelse|Job function)\s*$/i
const JOB_TITLE = /^\s*(Jobtitel|Job title)\s*$/i

test("employee create sends the picked title", async ({ page }) => {
  const fixture = await resolveFixture()
  let sent: any
  await blockMutations(page, (variables) => (sent = variables))
  await page.goto(`/employee/${fixture.person}/create/engagement`)
  await login(page)
  await searchAndPick(page, fixture.unitName)
  await page.fill("form input[name=user-key]", "E2E-TITLE")
  await pickFirstOption(page, "job-function")
  await pickFirstOption(page, "title")
  await pickFirstOption(page, "engagement-type")
  await submitForm(page)
  expect(sent?.input?.title, "title uuid in the create payload").toMatch(
    /^[0-9a-f-]{36}$/
  )
})

test("employee edit sends no title when it is untouched", async ({ page }) => {
  const fixture = await resolveFixture()
  let sent: any
  await blockMutations(page, (variables) => (sent = variables))
  await page.goto(
    `/employee/${fixture.person}/edit/engagement/${fixture.engagement}?from=${fixture.from}`
  )
  await login(page)
  await page.fill("form input[name=user-key]", "E2E-TITLE-EDITED")
  await submitForm(page)
  expect(sent?.input, "edit submitted a mutation").toBeTruthy()
  expect("title" in sent.input).toBe(false)
})

test("engagement table adds the title column next to the job function", async ({
  page,
}) => {
  const fixture = await resolveFixture()
  await page.goto(`/employee/${fixture.person}`)
  await login(page)
  await page.goto(`/employee/${fixture.person}#engagement`)
  const headers = page.locator("thead th")
  await expect(headers.filter({ hasText: JOB_FUNCTION })).toHaveCount(1)
  await expect(headers.filter({ hasText: JOB_TITLE })).toHaveCount(1)
})
