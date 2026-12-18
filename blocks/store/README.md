# store

Simulated one-page store (issue #51): address check, plans, add-ons, one-page checkout, demo confirmation and an abandoned-cart notice. Nothing is ordered and nothing is sent. Data, config and the Commerce plan are described in [docs/store.md](../../docs/store.md).

## Authoring (Document Authoring)

Model: `standalone`

One block, one cell. Everything in the cell is kept as the store's introduction. A link in the cell becomes the address form: its text is the button label and its href is where the form goes (author it to the store page itself, for example `/store`). Without a link, the form submits to the current page, labelled with the `store-check-availability` placeholder.

| Store |
| --- |
| ## Check availability at your address<br>Enter your address to see the plans available there.<br>[Check availability](/store) |

Page metadata for `/store`: `Offers: off` and `Lookup: off`, so the header's scroll bar (offers strip and address bar) doesn't show above the checkout.

Each plan's broadband label comes from its document in DA, `/products/<url key>`, made with the Broadband label schema (see docs/store.md, "Broadband labels").

The plans, add-ons, checkout and confirmation are built from the store data (`scripts/store-data.js`), not authored. Their wording comes from the `store-` keys in the placeholders sheet (`/placeholders`), listed in [docs/store.md](../../docs/store.md#store-text).

## Supported variations

None.

## Universal Editor fields

N/A (Document Authoring project)

## Requirements

```gherkin
Feature: Simulated store

  Background:
    Given the store page with the store block
    And store-mode is "mock"
    And after each address check I confirm the recommended address, unless a scenario says otherwise

  Scenario: The store asks to confirm a corrected address
    When I enter "450 Rnach Rd, Marfa, 99559" and press "Check availability"
    Then I see "Please confirm your address"
    And "Recommended" is selected and shows 450 Ranch Rd, Marfa, TX 79843-2927
    And "Original" shows 450 Rnach Rd, Marfa, 99559
    And keyboard focus is on the "Please confirm your address" heading
    And no plans are shown yet

  Scenario: Continue with the recommended address
    Given the confirmation for "450 Rnach Rd, Marfa, 99559"
    When I press "Continue"
    Then I see "Coverage found" for 450 Ranch Rd, Marfa, TX 79843-2927 and its plans
    And reloading the page shows the plans again without asking

  Scenario: Continue with the original address
    Given the confirmation for "100 Main St, Ashford, AL 36312"
    When I select "Original" and press "Continue"
    Then I see "Coverage found" for 100 Main St, Ashford, AL 36312, as typed
    And I see the Essentials, Unleashed and Unleashed Max plans
    And reloading the page shows the same address and plans without asking
    Because keeping the typed wording does not change where the address is

  Scenario: Edit the address
    Given the confirmation for "450 Rnach Rd, Marfa, 99559"
    When I press "Edit my address"
    Then the confirmation closes
    And keyboard focus is in the address field

  Scenario: An address that needs no correction is still confirmed
    When I enter "450 Ranch Rd, Marfa, TX 79843-2927" and press "Check availability"
    Then I see "Please confirm your address" with only 450 Ranch Rd, Marfa, TX 79843-2927
    And there is no choice between "Recommended" and "Original"

  Scenario: Checking an empty address clears the result
    Given coverage was found for "100 Main St, Ashford, AL 36312"
    When I clear the address field and press "Check availability"
    Then I see "Enter your address" under the field
    And the coverage result, plans and checkout are gone
    And reloading the page does not bring them back

  Scenario: ZIP first fills in the city and state
    When I enter "79843" and press "Check availability"
    Then I see "Add your street address"
    And the address field holds "Marfa, TX 79843" with the cursor at its start
    When I type "450 Ranch Rd, " and press "Check availability"
    Then I see "Please confirm your address" recommending 450 Ranch Rd, Marfa, TX 79843-2927

  Scenario: The correction stays close to what was typed
    When I enter "451 Ranch Rd, Marfa, TX 79843" and press "Check availability"
    Then I see "Not available" without a confirmation
    Because a different house number is a different address

  Scenario: No match means nothing to confirm
    When I enter "123 Main St, Nowhere, KS 99999" and press "Check availability"
    Then I see "Not available" without a confirmation

  Scenario: Covered address shows its plans
    When I enter "100 Main St, Ashford, AL 36312" and press "Check availability"
    Then I see "Coverage found" for 100 Main St, Ashford, AL 36312
    And I see the Essentials, Unleashed and Unleashed Max plans
    And the address is no longer in the page URL

  Scenario: Address with a limited plan list
    When I enter "3500 Mesa Verde Rd, Kayenta, AZ 86033" and press "Check availability"
    Then I see only the Essentials and Unleashed plans

  Scenario: An address with its own plan family
    When I enter "450 Ranch Rd, Marfa, TX 79843" and press "Check availability"
    Then I see only the Unlimited Bronze 12, Silver 12 and Gold 12 plans
    And Unlimited Bronze 12 shows $69.99/mo. for 3 months, then $99.99/mo.

  Scenario: Address-only plans stay at their addresses
    When I enter "100 Main St, Ashford, AL 36312" and press "Check availability"
    Then I don't see the Unlimited Bronze, Silver or Gold 12 plans

  Scenario: Every order includes the required monthly fees
    When I pick any plan
    Then the summary lists Equipment lease at $15.00/mo. and Administrative Cost Recovery Fee at $3.49/mo.

  Scenario: Address without coverage
    When I enter "123 Broadway, New York, NY 10006" and press "Check availability"
    Then I see that service is not available at this address
    And I see no plans

  Scenario: Address without a ZIP that matches no test address
    When I enter "1 Test Rd" and press "Check availability"
    Then I am asked to include my ZIP code

  Scenario: Picking a plan and add-ons updates the summary
    Given a covered address
    When I pick the Unleashed plan
    And I add Viasat CyberProtect
    Then the summary lists Unleashed, the equipment lease, installation and CyberProtect
    And it shows the monthly total with promotions, the monthly total after promotions and the one-time total

  Scenario: Only one EasyCare tier
    Given a covered address and a picked plan
    When I pick EasyCare and then EasyCare+
    Then only EasyCare+ is selected

  Scenario: EasyCare included with Unleashed Max
    Given a covered address
    When I pick Unleashed Max
    Then EasyCare shows as included at no cost

  Scenario: Add-ons not sold in the address's state are hidden
    When I enter "7 Sawmill Rd, Quincy, CA 95971" and pick a plan
    Then EasyCare Premium is not offered

  Scenario: An included add-on not sold in the state is dropped
    When I enter "200 Ridgecrest Dr, Bethel, AK 99559" and pick Unleashed Max
    Then no EasyCare tier is offered
    And the summary does not list EasyCare as included

  Scenario: An address picked from the suggestions
    Given the address suggestions from PR #65
    When I type "450 Ran" into the store's address field, pick "450 Ranch Rd, Marfa, TX, 79843" and submit
    Then I see "Please confirm your address" with 450 Ranch Rd, Marfa, TX 79843
    And the URL is /store with no address in it

  Scenario: Store text comes from the placeholders sheet
    Given the placeholders sheet's "store-plans-heading" says "Pick a plan"
    When I check a covered address
    Then the plans heading reads "Pick a plan"

  Scenario: Store text cannot load
    Given the placeholders sheet is missing, or a "store-" key has no text
    When I open the store page
    Then I see "Store unavailable" and no address form
    And the missing keys are named in the browser console

  Scenario: Store data cannot load
    Given the products or coverage sheet is missing or empty
    When I open the store page and enter an address
    Then I see "Store unavailable" instead of the coverage result and plans
    And the reason is logged in the browser console

  Scenario: Checkout and demo confirmation
    Given a covered address and a picked plan
    When I fill in my name, email, phone and an installation date
    And I press "Place demo order"
    Then I see a confirmation that says this is a demo, with a DEMO reference
    And no network request carries my details
    And the saved cart is cleared

  Scenario: Missing checkout details
    Given a covered address and a picked plan
    When I press "Place demo order" with an empty email
    Then the email field reports that it is required and nothing is placed

  Scenario: Suggested dates are off by default
    Given I opened "/store" without "?dates=1" in this tab
    When I pick a plan
    Then checkout shows the plain date field

  Scenario: Suggested installation dates
    Given I opened "/store?dates=1", and have a covered address and a picked plan
    Then checkout lists 6 dates, soonest first, each with its day and date
    And the first open date is marked "Soonest available"
    And a note says the dates are simulated
    When I press "Show more dates"
    Then 6 more dates show, and keyboard focus is on the first open one of them

  Scenario: The switch is kept for the tab
    Given I opened the Plans page with "?store=1&dates=1"
    When I go to the store and check an address
    Then checkout suggests installation dates
    When I open "/store?dates=0"
    Then checkout shows the plain date field

  Scenario Outline: The dates follow the rules sheet
    Given the installation dates sheet has the rule <rule> with the value <value>
    When checkout suggests dates
    Then <result>

    Examples:
      | rule           | value        | result                                         |
      | lead_days      | 2            | no date is earlier than 2 days from today      |
      | days_ahead     | 30           | no date is later than 30 days from today       |
      | closed_weekday | Sunday       | no Sunday is listed                            |
      | closed_date    | 2026-12-25   | December 25, 2026 is not listed                |
      | window         | 8 am – 12 pm | "8 am – 12 pm" is a time window of each date   |

  Scenario: Pick a date and time window
    Given checkout suggests installation dates
    When I pick a date
    Then its first open time window is selected
    And the order summary shows the date and the window
    When I pick another window, then another date where that window is open
    Then my window stays selected

  Scenario: Full dates and windows
    Given a window's simulated bookings have reached its capacity
    Then the window shows "Full" and can't be picked
    And a date whose windows are all full shows "Full" and can't be picked

  Scenario: No time windows
    Given the installation dates sheet has no "window" rows
    When I pick a date
    Then no time windows show, and the order summary shows only the date

  Scenario: Suggested date on the confirmation
    Given I picked a date and window and filled in my contact details
    When I press "Place demo order"
    Then the confirmation shows the date and the window

  Scenario: No suggested date picked
    Given checkout suggests installation dates and I filled in my contact details
    When I press "Place demo order" without picking a date
    Then I see "Choose an installation date" and nothing is placed

  Scenario: No open dates
    Given every date is full
    Then checkout says no installation dates are available
    And the order can't be placed

  Scenario: The picked date survives a reload in the same tab
    Given I picked a date and window
    When I reload the page
    Then the same date and window are selected
    When I check a different address
    Then no date is selected

  Scenario: Suggested dates cannot load
    Given the installation dates sheet is missing, or a "store-dates-" key has no text
    When I open "/store?dates=1" and pick a plan
    Then checkout shows the plain date field
    And the reason is logged in the browser console

  Scenario: Suggested dates with a keyboard and screen reader
    Given checkout suggests installation dates
    Then Tab reaches the dates and the time windows, and arrow keys move between the open ones
    And the group's description names the full dates on show
    And picking a date announces the date with its window

  Scenario: Abandoned-cart notice
    Given a covered address and a picked plan
    When I don't move the pointer, type, scroll, touch or change a field for 45 seconds
    Then "Still thinking it over?" appears
    When I press "Complete your order"
    Then the checkout is in view with my plan and add-ons still selected

  Scenario: Dismissing the notice
    Given the abandoned-cart notice is showing
    When I press its dismiss button or Escape
    Then the notice closes

  Scenario: Selection survives a reload in the same tab
    Given a covered address, a picked plan and add-ons
    When I reload the page
    Then the same address, plan and add-ons are shown

  Scenario: A plan button opens the store with that plan
    Given store-entry is "param" and I opened the site with "?store=1"
    And I am on the Plans page without "?store=1" in its URL
    When I press "Get Viasat Unleashed Max"
    Then the store opens without a plan in its URL
    And after I check "100 Main St, Ashford, AL 36312" and press "Continue", Unleashed Max is selected

  Scenario: A plan the address doesn't offer is not selected
    Given I opened "/store?plan=unleashed-max"
    When I check "450 Ranch Rd, Marfa, TX 79843" and press "Continue"
    Then I see the Bronze, Silver and Gold 12 plans and none is selected

  Scenario: The demo switch is off
    Given store-entry is "off", or I opened a page with "?store=0"
    When I press a plan button or check an address on an existing page
    Then I go to buy.viasat.com as before

  Scenario: The store page has no header bar
    Given the store page has page metadata "Offers: off" and "Lookup: off"
    When I scroll the page
    Then no offers strip or address bar shows under the header

  Scenario: A plan's broadband label matches Viasat's
    Given the broadband label document "/products/essentials" has the Essentials label from buy.viasat.com
    When I check "100 Main St, Ashford, AL 36312" and press "Continue"
    Then the Essentials card has a "View Broadband facts" link
    And the link moves to the Essentials label in the "Broadband label" section under the store
    And the Monthly Service Fee "$39.99/month" and "Monthly Service Fee will be $69.99 after 12 months." come from the catalog
    And every other line reads as on Viasat's Essentials label, in the same order
    And its links open in a new tab

  Scenario: Plan cards show features and the price lock
    Given the products sheet lists features and "price_lock: yes" for Essentials
    When the Essentials card shows
    Then its features show as a check list
    And "Plus, 2-year price lock guarantee***" shows with a lock icon
    And the price lock note shows under the plans

  Scenario: A highlight tab on a plan card
    Given the products sheet has the highlight "Priority Network" for Unleashed Max
    When the Unleashed Max card shows
    Then a "Priority Network" tab sits on the card's top edge

  Scenario: A plan without a label document still sells
    Given a plan has no broadband label document, or it does not load
    Then its card shows without a label
    And the plan can be ordered as before

  Scenario: Keyboard use
    Given a covered address
    Then I can pick a plan, add-ons and complete checkout with the keyboard alone
    And every control shows a visible focus ring
```

## Usage

Store page (`/store`). Existing pages send their address lookup and buy.viasat.com links here only when the site config's `store-entry` allows it (see docs/store.md). `/store?plan=unleashed-max` (URL key or SKU) selects that plan once an address offers it. `/store?dates=1` suggests installation dates instead of the plain date field, with rules authored in `/data/mock/store-install-dates` (see [docs/store.md](../../docs/store.md#installation-dates)).
