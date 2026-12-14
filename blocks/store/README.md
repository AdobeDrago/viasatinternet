# store

Simulated one-page store (issue #51): address check, plans, add-ons, one-page checkout, demo confirmation and an abandoned-cart notice. Nothing is ordered and nothing is sent. Data, config and the Commerce plan are described in [docs/store.md](../../docs/store.md).

## Authoring (Document Authoring)

Model: `standalone`

One block, one cell. Everything in the cell is kept as the store's introduction. A link in the cell becomes the address form: its text is the button label and its href is where the form goes (author it to the store page itself, for example `/store`). Without a link, the form submits to the current page with the label "Check availability".

| Store |
| --- |
| ## Check availability at your address<br>Enter your address to see the plans available there.<br>[Check availability](/store) |

The plans, add-ons, checkout and confirmation are built from the store data (`scripts/store-data.js`), not authored.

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

  Scenario: Covered address shows its plans
    When I enter "450 Ranch Rd, Marfa, TX 79843" and press "Check availability"
    Then I see "Coverage found" for 450 Ranch Rd, Marfa, TX 79843
    And I see the Essentials, Unleashed and Unleashed Max plans
    And the address is no longer in the page URL

  Scenario: Address with a limited plan list
    When I enter "3500 Mesa Verde Rd, Kayenta, AZ 86033" and press "Check availability"
    Then I see only the Essentials and Unleashed plans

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

  Scenario: Abandoned-cart notice
    Given a covered address and a picked plan
    When I don't move the pointer, type, scroll or touch for 20 seconds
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

  Scenario: Keyboard use
    Given a covered address
    Then I can pick a plan, add-ons and complete checkout with the keyboard alone
    And every control shows a visible focus ring
```

## Usage

Store page (`/store`). Existing pages send their address lookup here only when the site config's `store-entry` allows it (see docs/store.md).
