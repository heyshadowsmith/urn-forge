Feature: A rule that rules use

  A rule or a when can use a rule by its name, and the compiler puts it in place. A rule that is
  applied needs a failure message; a rule that is only in other rules does not. A rule cannot have the
  name when, which is the guard of an output, or the name of a function of the rule language.

  Scenario Outline: A rule with a free name, and a failure message where it is applied, is accepted
    When I run "check_rule" with:
      | rule_name | applied   | has_failure_message |
      | <name>    | <applied> | <message>           |
    Then the output is "rule_accepted"

    Examples:
      | name     | applied | message |
      | can_kick | false   | false   |
      | kicks    | true    | true    |
      | can_kick | false   | true    |

  Scenario Outline: A rule with a taken name, or applied with no failure message, is refused
    When I run "check_rule" with:
      | rule_name | applied   | has_failure_message |
      | <name>    | <applied> | <message>           |
    Then the output is "rule_refused":
      | problem_text |
      | <problem>    |

    Examples:
      | name  | applied | message | problem                                                                |
      | when  | false   | false   | when is the guard of an output; give the rule another name             |
      | size  | false   | false   | size is a function of the rule language; give the rule another name    |
      | has   | true    | true    | has is a function of the rule language; give the rule another name     |
      | kicks | true    | false   | kicks is applied, so it needs failure_message: what a failure of it says |
