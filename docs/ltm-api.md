# LTM API documentation

The browser makes the following requests while opening, signing, encrypting, and
saving one LTM form. These are captured from the e-GP tenderer pages and require
the logged-in e-GP session.

## Request format

All captured POST requests in this document use the following content type:

```text
Content-Type: application/x-www-form-urlencoded
```

The payload examples below preserve the body values captured for each endpoint.

## 1. Open the LTM form

Endpoint:

`https://www.eprocure.gov.bd/CascadeLinkServlet`

POST payload:

| Field | Value |
| --- | --- |
| `pageName` | `http://www.eprocure.gov.bd/tenderer/BidFormLTM.jsp` |
| `parentLink` | `null` |

Form-encoded request body:

```text
pageName=http%3A%2F%2Fwww.eprocure.gov.bd%2Ftenderer%2FBidFormLTM.jsp&parentLink=null
```

Example successful response:

```json
{
  "ok": true,
  "response": null,
  "status": 200,
  "statusText": "OK"
}
```

## 2. Sign / verify password

Endpoint:

`https://www.eprocure.gov.bd/EncryptionServlet`

POST payload:

| Field | Value |
| --- | --- |
| `param1` | `Tender2024` |
| `param2` | `190380` |
| `funName` | `verifyPWD` |

`param1` and `param2` are captured values from one signing session; they may be
tender- or session-specific and should not be treated as constants.

## 3. Encrypt

Endpoint:

`https://www.eprocure.gov.bd/EncryptionServlet`

The request body is a JSON array containing the form row to encrypt:

```json
[
  {
    "tenderId": "1396638",
    "priceBid": "no",
    "formType": "na",
    "rowCount": 1,
    "datatypeId": "row2982610_1_2",
    "datatypeData": "I Agree"
  }
]
```

The identifiers and values above are captured from one LTM form and can vary by
tender and form.

Example successful response:

```json
{
  "ok": true,
  "response": {
    "JsonData": [
      {
        "datatypeData": "EcBE5UVRNkA=laIAxXTTJ/Y=",
        "datatypeId": "row2982610_1_2"
      }
    ]
  },
  "status": 200,
  "statusText": "OK"
}
```

## 4. Save the encrypted form

Endpoint:

`https://www.eprocure.gov.bd/CascadeLinkServlet`

Request method: `POST`

POST payload:

| Field | Value |
| --- | --- |
| `pageName` | `http://www.eprocure.gov.bd/tenderer/LotTendPrep.jsp` |
| `parentLink` | `null` |

## Re-encryption workflow

After the form is saved, opening its **Encrypt** link displays the form in a
decrypted state. The following requests are part of the re-encryption flow.

### 5. Open the saved form's Encrypt link

Endpoint:

`https://www.eprocure.gov.bd/CascadeLinkServlet`

POST payload:

| Field | Value |
| --- | --- |
| `pageName` | `http://www.eprocure.gov.bd/tenderer/BidFormLTM.jsp` |
| `parentLink` | `525` |

### 6. Decrypt and verify password

Clicking **Decrypt** opens the Verify Password modal. Password verification
calls:

`https://www.eprocure.gov.bd/LoginSrBean`

POST payload:

| Field | Value |
| --- | --- |
| `param1` | `Tender2024` |
| `param2` | `190380` |
| `funName` | `verifyPWD` |

Example successful response:

```json
{
  "ok": true,
  "response": "1_1c9cf4f07eb23a5b7c202270c1788e7853cddebb",
  "status": 200,
  "statusText": "OK"
}
```

At the same time, the form data is sent to:

`https://www.eprocure.gov.bd/DecryptionServlet`

Payload:

```json
[
  {
    "componentId": "row2982610_1_2",
    "componentData": "qIcqRiDrlwU.../MBalij6tcQ=",
    "componentType": "idcombodetail"
  }
]
```

The `componentData` value above is a partially captured example.

Captured request:

```json
[
  {
    "componentId": "row2982610_1_2",
    "componentData": "yM1OFNHb5G0=B3lJuMZ0wVY=",
    "componentType": "idcombodetail"
  }
]
```

Example successful response:

```json
{
  "ok": true,
  "response": {
    "JsonData": [
      {
        "componentData": "I Agree",
        "componentId": "row2982610_1_2"
      }
    ]
  },
  "status": 200,
  "statusText": "OK"
}
```

### 7. Encrypt and Save

Clicking **Encrypt and Save** calls:

`https://www.eprocure.gov.bd/EncryptionBidServlet`

Payload:

```json
{
  "tenderId": "1396638",
  "formData": [
    {
      "datatypeId": "row2982610_1_2",
      "datatypeData": "I Agree"
    }
  ]
}
```

Example successful response:

```json
{
  "ok": true,
  "response": {
    "JsonData": [
      {
        "datatypeData": "dH6Ju+1NAC8=Mc1TptsX/lg=",
        "datatypeId": "row2982610_1_2"
      }
    ]
  },
  "status": 200,
  "statusText": "OK"
}
```

Another captured successful response from the same request:

```json
{
  "ok": true,
  "response": {
    "JsonData": [
      {
        "datatypeData": "wsYomXKArgg=PcI9CFzjrTQ=",
        "datatypeId": "row2982610_1_2"
      }
    ]
  },
  "status": 200,
  "statusText": "OK"
}
```

This completes the re-encryption workflow for the saved LTM form.
