Feature: Where a rule can use a rule

  The compiler puts a rule that another rule uses in place, so a rule works where its own text works: a
  rule that reads self, in a rule of a definition; a rule that reads output, in a rule of an output or an
  operation. A when chooses the output before there is one, so it cannot read output. A rule of a
  definition can use a standard rule. A use of a deprecated rule gives the warning deprecated-use.

  Scenario Outline: A rule used where its text works compiles
    When I run "compile_rule_use" with:
      | call_text | used_rule_text | used_deprecated | use_place |
      | <call>    | <used>         | <deprecated>    | <place>   |
    Then the output is "rule_use_compiled":
      | warning_codes |
      | <warnings>    |

    Examples:
      | call                  | used                 | deprecated | place      | warnings          |
      | used()                | self > 0             | false      | definition | []                |
      | used()                | input.count > 0      | false      | when       | []                |
      | used()                | input.count > 0      | false      | operation  | []                |
      | used()                | output.count > 0     | false      | output     | []                |
      | maximum(10) && used() | self > 0             | false      | definition | []                |
      | used()                | input.count > 0      | true       | when       | ["deprecated-use"] |
      | used()                | self > 0             | true       | definition | ["deprecated-use"] |

  Scenario Outline: A rule used where its text does not work is refused
    When I run "compile_rule_use" with:
      | call_text | used_rule_text | use_place |
      | <call>    | <used>         | <place>   |
    Then the output is "rule_use_refused":
      | error_codes |
      | <errors>    |

    Examples:
      | call        | used             | place     | errors           |
      | used()      | output.count > 0 | when      | ["rule-scope"]   |
      | used()      | self > 0         | output    | ["rule-scope"]   |
      | used()      | self > 0         | operation | ["rule-scope"]   |
      | maximum(10) |                  | when      | ["rule-scope"]   |
      | unknown()   |                  | output    | ["rule-syntax"]  |

  Scenario: A refused manifest has an error
    When I check a "rule_use_refused" with:
      | error_codes |
      | []          |
    Then the value is rejected by "has_an_error" of "rule_use_refused"

  Scenario: A place that is not a place of a rule is rejected at the boundary
    When I run "compile_rule_use" with:
      | call_text | use_place |
      | used()    | input     |
    Then the input is rejected by "enum" of "use_place"
