Feature: The failure of a guard

  When the core answers an output whose guard does not hold, the call is a ContractViolation with the
  rule when. Its message names the operation, the output that it must answer, and the when of that
  output; for otherwise, the negation of each earlier when.

  Scenario Outline: A failure names the output and its guard
    When I run "describe_guard" with:
      | guard_operation | output_name | when_text | earlier_whens |
      | land            | <output>    | <when>    | <earlier>     |
    Then the output is "guard_failure":
      | failure_text |
      | <failure>    |

    Examples:
      | output       | when                                          | earlier                                                                 | failure                                                                                                                       |
      | thud         | input.landed && input.fall_speed > 200.0      | []                                                                      | land must answer thud when input.landed && input.fall_speed > 200.0                                                           |
      | soft_landing |                                               | ["input.fall_speed > 1200.0", "input.landed && input.fall_speed > 200.0"] | land must answer soft_landing when no other output holds: not input.fall_speed > 1200.0, not input.landed && input.fall_speed > 200.0 |
