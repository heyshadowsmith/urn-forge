Feature: The terms that contract_language shares with other domains

  A domain of self/ cannot read a definition of another domain: it declares each term that it shares,
  and tests/self.test.ts keeps each copy equal to the others. Thus each rule of a shared term holds in
  each domain that declares it, and a scenario of each domain breaks it.

  Scenario Outline: A value that breaks a rule of a shared term is rejected
    When I check a "<holder>" with:
      | <property> |
      | <value>    |
    Then the value is rejected by "<rule>" of "<term>"

    Examples:
      | holder            | property      | value    | rule    | term      |
      | rule_use_compiled | warning_codes | ["nope"] | enum    | code      |
      | output_guard      | output_name   | Bad Name | pattern | part_name |
