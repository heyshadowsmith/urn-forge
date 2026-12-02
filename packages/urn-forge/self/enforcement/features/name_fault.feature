Feature: The faults of a call with otherwise

  runOperation with { otherwise } never gives a failure: on a failure it gives the value of otherwise,
  no output, and one fault for each failure. A fault is the operation, a colon, and the failure
  message, so a caller can show it or log it with no code of its own.

  Scenario Outline: A fault names the operation and the failure message
    When I run "name_fault" with:
      | fault_operation | failure_message |
      | <operation>     | <message>       |
    Then the output is "fault":
      | fault_text |
      | <fault>    |

    Examples:
      | operation | message                       | fault                               |
      | land      | The impact must grow to 1300  | land: The impact must grow to 1300  |
      | take_off  | Must be at least 0            | take_off: Must be at least 0        |

  Scenario: A settled call has an output and no fault, or faults and no output
    When I check a "call_settled" with:
      | value         | output | faults |
      | {"rise": -700} | jump   | []     |
    Then the value is accepted

  Scenario: A settled call on a failure has the value of otherwise and its faults
    When I check a "call_settled" with:
      | value | faults                           |
      | 0     | ["land: Must be at least 0"]     |
    Then the value is accepted

  Scenario Outline: A settled call that breaks a rule is not a settled call
    When I check a "call_settled" with:
      | value | output   | faults   |
      | 0     | <output> | <faults> |
    Then the value is rejected by "<rule>" of "<definition>"

    Examples:
      | rule             | definition   | output | faults                     |
      | output_or_faults | call_settled | land   | ["land: Must be at least 0"] |
      | output_or_faults | call_settled |        | []                         |
      | pattern          | fault_text   | land   | ["Must be at least 0"]     |
