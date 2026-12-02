Feature: The terms that enforcement shares with other domains

  A domain of self/ cannot read a definition of another domain: it declares each term that it shares,
  and tests/self.test.ts keeps each copy equal to the others. Thus each rule of a shared term holds in
  each domain that declares it, and a scenario of each domain breaks it.

  Scenario Outline: A value that breaks a rule of a shared term is rejected
    When I check a "<holder>" with:
      | <property> |
      | <value>    |
    Then the value is rejected by "<rule>" of "<term>"

    Examples:
      | holder                | property     | value | rule      | term           |
      | guard_failure         | failure_text | ""    | minLength | failure_text   |
      | guard_failure         | failure_text | " "   | pattern   | failure_text   |
      | guard_message_request | when_text    | " "   | pattern   | rule_text      |
      | call_answered         | operation    | Bad   | pattern   | operation_name |

  Scenario Outline: The value of an answer is any JSON value
    When I check a "call_settled" with:
      | value   | output | faults |
      | <value> | run    | []     |
    Then the value is accepted

    Examples:
      | value  |
      | true   |
      | [1, 2] |
